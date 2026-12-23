import semver from "semver";
import type { Change, Conflict, Manifest } from "./types.js";
import type { VersionInfo } from "./registry.js";
import { scoreChange } from "./score.js";

// Gives the solver a way to look up a package's versions (real registry or a test double).
export type VersionSource = (name: string) => Promise<VersionInfo[]>;

const SECTIONS = ["dependencies", "devDependencies", "optionalDependencies"] as const;
type Section = (typeof SECTIONS)[number];

const MAX_NEEDER_OPTIONS = 5; // major lines tried for the package that has the requirement
const MAX_NEEDED_OPTIONS = 4; // major lines tried for the package that is required

export function declaredSpec(
  manifest: Manifest,
  name: string,
): { spec: string; section: Section } | undefined {
  for (const section of SECTIONS) {
    const spec = manifest?.[section]?.[name];
    if (typeof spec === "string") return { spec, section };
  }
  return undefined;
}

async function safeVersions(source: VersionSource, name: string): Promise<VersionInfo[]> {
  try {
    return await source(name);
  } catch {
    return [];
  }
}

// Cheapest first. For equal scores the earlier (newer) version wins.
function cheapest(list: Change[], n: number): Change[] {
  return list
    .map((change, index) => ({ change, index, score: scoreChange(change) }))
    .sort((a, b) => a.score - b.score || a.index - b.index)
    .slice(0, n)
    .map((x) => x.change);
}

// Ideas for fixing ONE conflict: change the package that has the requirement,
// or change the package it requires. One idea per major version line.
export async function candidatesFor(
  conflict: Conflict,
  manifest: Manifest,
  source: VersionSource,
): Promise<Change[]> {
  const { needer, needed, current } = conflict;
  if (!needer || !needed || !current) return [];
  const out: Change[] = [];

  // (a) a different version of the package that has the requirement
  const neederDeclared = declaredSpec(manifest, needer.name);
  const newestA = new Map<number, string>();
  for (const v of await safeVersions(source, needer.name)) {
    if (v.version === needer.version) continue;
    const range = v.peerDependencies[needed.name];
    if (range === undefined) {
      if (semver.lt(v.version, needer.version)) continue; // older than the version that has the requirement
    } else if (!semver.satisfies(current.version, range, { includePrerelease: true })) {
      continue;
    }
    const major = semver.major(v.version);
    if (!newestA.has(major)) newestA.set(major, v.version);
  }
  const a: Change[] = [...newestA.values()].map((version) => ({
    name: needer.name,
    from: neederDeclared?.spec ?? null,
    to: version,
    direct: Boolean(neederDeclared),
  }));
  out.push(...cheapest(a, MAX_NEEDER_OPTIONS));

  // (b) a different version of the package that is required
  const neededDeclared = declaredSpec(manifest, needed.name);
  const newestB = new Map<number, string>();
  for (const v of await safeVersions(source, needed.name)) {
    if (v.version === current.version) continue;
    if (!semver.satisfies(v.version, needed.spec, { includePrerelease: true })) continue;
    const major = semver.major(v.version);
    if (!newestB.has(major)) newestB.set(major, v.version);
  }
  const b: Change[] = [...newestB.values()].map((version) => ({
    name: needed.name,
    from: neededDeclared?.spec ?? null,
    to: version,
    direct: Boolean(neededDeclared),
  }));
  out.push(...cheapest(b, MAX_NEEDED_OPTIONS));

  return out;
}
