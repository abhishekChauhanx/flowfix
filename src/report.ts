import semver from "semver";
import type { Change, Conflict, Manifest } from "./types.js";
import { declaredSpec } from "./candidates.js";

export function describeChange(c: Change): string {
  return `${c.name}: ${c.from ?? "(not in package.json)"} -> ^${c.to}`;
}

export function installCommands(changes: Change[], manifest: Manifest): string[] {
  const prod: string[] = [];
  const dev: string[] = [];
  for (const c of changes) {
    const target = declaredSpec(manifest, c.name)?.section === "devDependencies" ? dev : prod;
    target.push(`${c.name}@^${c.to}`);
  }
  const commands: string[] = [];
  if (prod.length) commands.push(`npm install ${prod.join(" ")}`);
  if (dev.length) commands.push(`npm install -D ${dev.join(" ")}`);
  return commands;
}

function minVersionOf(spec: string): semver.SemVer | null {
  try {
    return semver.minVersion(spec);
  } catch {
    return null;
  }
}

// True when the fix lowers a package that the user wrote in their own package.json.
function lowersUserPackage(c: Change): boolean {
  if (!c.direct || c.from === null) return false;
  const from = minVersionOf(c.from);
  return from !== null && semver.lt(c.to, from);
}

export function warningsFor(changes: Change[]): string[] {
  return changes
    .filter(lowersUserPackage)
    .map((c) => `This lowers ${c.name} (you chose ${c.from}) to ${c.to}. Check that your code still works with it.`);
}

// Versions the maintainers marked deprecated: they install, but the user should know.
export function deprecatedNotes(changes: Change[]): string[] {
  return changes
    .filter((c) => c.deprecated)
    .map((c) => `${c.name}@${c.to} is marked deprecated by its maintainers. It installs, but plan to move off it.`);
}

// A fix is risky when it lowers a package you chose by 2 or more major versions.
export function riskyReasons(changes: Change[]): string[] {
  const reasons: string[] = [];
  for (const c of changes) {
    if (!c.direct || c.from === null) continue;
    const from = minVersionOf(c.from);
    if (!from) continue;
    const drop = from.major - semver.major(c.to);
    if (drop >= 2) {
      reasons.push(`lowers ${c.name} from ${from.version} to ${c.to} (${drop} major versions)`);
    }
  }
  return reasons;
}

// What to tell the user when no verified fix was found within the search limits.
export function unsolvedAdvice(conflict: Conflict): string[] {
  const { needer, needed, current } = conflict;
  if (!needer || !needed) return [];
  const have = current ? `${current.name} ${current.version}` : needed.name;
  return [
    "peerfix did not find a safe combination within its search limits (up to 3 package changes and 40 install checks).",
    `Next steps: ask the maintainers of ${needer.name} to support ${have}, or look for a replacement for ${needer.name}.`,
  ];
}
