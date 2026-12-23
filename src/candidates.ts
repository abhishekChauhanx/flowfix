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

function lowestVersionOf(spec: string): semver.SemVer | null {
  try {
    return semver.minVersion(spec);
  } catch {
    return null; // tags like "latest", URLs and other non-version specs
  }
}

async function safeVersions(source: VersionSource, name: string): Promise<VersionInfo[]> {
  try {
    return await source(name);
  } catch {
    return [];
  }
}

// One version per major line: the newest healthy one, or the newest deprecated one
// when the whole line is deprecated.
function pickPerMajor(list: VersionInfo[]): VersionInfo[] {
  const byMajor = new Map<number, VersionInfo>();
  for (const v of [...list].sort((a, b) => semver.rcompare(a.version, b.version))) {
    const major = semver.major(v.version);
    const best = byMajor.get(major);
    if (!best || (best.deprecated && !v.deprecated)) byMajor.set(major, v);
  }
  return [...byMajor.values()];
}

function toChange(name: string, declared: string | undefined, v: VersionInfo): Change {
  return {
    name,
    from: declared ?? null,
    to: v.version,
    direct: declared !== undefined,
    ...(v.deprecated ? { deprecated: true } : {}),
  };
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

  // (a) a different version of the package that has the requirement.
  // If the user wrote this package themselves, never go below the version they chose.
  const neederDeclared = declaredSpec(manifest, needer.name);
  const neederFloor = neederDeclared ? lowestVersionOf(neederDeclared.spec) : null;
  const eligibleA = (await safeVersions(source, needer.name)).filter((v) => {
    if (v.version === needer.version) return false;
    if (neederFloor && semver.lt(v.version, neederFloor)) return false;
    const range = v.peerDependencies[needed.name];
    if (range === undefined) return !semver.lt(v.version, needer.version);
    return semver.satisfies(current.version, range, { includePrerelease: true });
  });
  out.push(
    ...cheapest(
      pickPerMajor(eligibleA).map((v) => toChange(needer.name, neederDeclared?.spec, v)),
      MAX_NEEDER_OPTIONS,
    ),
  );

  // (b) a different version of the package that is required
  const neededDeclared = declaredSpec(manifest, needed.name);
  const eligibleB = (await safeVersions(source, needed.name)).filter(
    (v) =>
      v.version !== current.version &&
      semver.satisfies(v.version, needed.spec, { includePrerelease: true }),
  );
  out.push(
    ...cheapest(
      pickPerMajor(eligibleB).map((v) => toChange(needed.name, neededDeclared?.spec, v)),
      MAX_NEEDED_OPTIONS,
    ),
  );

  return out;
}
