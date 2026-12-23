import semver from "semver";
import type { Change, Fix } from "./types.js";

// Lower score = better fix. Numbers are a first guess; tune them using the test cases.
export const WEIGHTS = {
  perChange: 5,       // every changed package costs something
  patch: 1,
  minor: 3,
  major: 10,
  extraMajor: 4,      // each additional major version beyond the first
  downgradePatch: 2,  // extra cost when we lower a package the USER chose
  downgradeMinor: 8,
  downgradeMajor: 40,
  newDependency: 2,   // adding a package that was not in package.json
  deprecated: 6,      // extra cost when the target version is marked deprecated
} as const;

function toVersion(spec: string): semver.SemVer | null {
  try {
    const exact = semver.valid(spec);
    if (exact) return new semver.SemVer(exact);
    return semver.minVersion(spec);
  } catch {
    return null;
  }
}

function baseScore(change: Change): number {
  if (change.from === change.to) return 0;
  if (change.from === null) return WEIGHTS.perChange + WEIGHTS.newDependency;

  const from = toVersion(change.from);
  const to = toVersion(change.to);
  if (!from || !to) return WEIGHTS.perChange + WEIGHTS.major; // unknown: assume risky

  const diff = semver.diff(from, to);
  if (!diff) return WEIGHTS.perChange; // same version, different range text
  const size = diff.includes("major") ? "major" : diff.includes("minor") ? "minor" : "patch";

  let score = WEIGHTS.perChange + WEIGHTS[size];
  if (size === "major") {
    score += WEIGHTS.extraMajor * Math.max(0, Math.abs(to.major - from.major) - 1);
  }
  if (change.direct && semver.lt(to, from)) {
    score +=
      size === "major" ? WEIGHTS.downgradeMajor
      : size === "minor" ? WEIGHTS.downgradeMinor
      : WEIGHTS.downgradePatch;
  }
  return score;
}

export function scoreChange(change: Change): number {
  const base = baseScore(change);
  if (change.from === change.to) return base;
  return base + (change.deprecated ? WEIGHTS.deprecated : 0);
}

export function scoreFix(fix: Fix): number {
  return fix.changes.reduce((sum, c) => sum + scoreChange(c), 0);
}

export function rankFixes(fixes: Fix[]): Fix[] {
  return [...fixes].sort((a, b) => scoreFix(a) - scoreFix(b));
}
