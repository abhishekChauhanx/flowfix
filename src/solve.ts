import semver from "semver";
import { readFile, access } from "node:fs/promises";
import { join } from "node:path";
import type { Change, Conflict, DetectResult, Manifest } from "./types.js";
import { declaredSpec, candidatesFor, type VersionSource } from "./candidates.js";
import { detectManifest } from "./detect.js";
import { getVersions } from "./registry.js";
import { scoreFix } from "./score.js";
import { riskyReasons } from "./report.js";
import { checkManifest, mustRefuse, type Finding } from "./guard.js";

export type Solution = { changes: Change[]; score: number };

export type SolveResult =
  | { status: "no-conflict" }
  | { status: "solved"; conflict: Conflict; solutions: Solution[]; detections: number; manifest: Manifest }
  | { status: "unsolved"; conflict: Conflict; detections: number; manifest: Manifest; errors: string[]; timedOut: boolean }
  | { status: "blocked"; code: string; package?: string; message: string }
  | { status: "error"; message: string };

export type SolveOptions = {
  allowNonRegistry?: boolean; // analyse projects that have git, URL or file dependencies
  before?: Date;
  maxDepth?: number;       // most packages one fix may change
  maxDetections?: number;  // most dry-run checks to spend
  maxExtraChecks?: number; // checks to spend on alternatives after the first verified fix
  timeLimitMs?: number;    // stop searching after this long
  now?: () => number;      // clock, replaceable in tests
  maxSolutions?: number;   // stop after this many verified fixes
};

export type SolveDeps = {
  detect: (manifest: Manifest) => Promise<DetectResult>;
  versions: VersionSource;
};

// Returns a copy of the manifest with the changes written in. The original is untouched.
export function applyChanges(manifest: Manifest, changes: Change[]): Manifest {
  const next: Manifest = JSON.parse(JSON.stringify(manifest));
  for (const c of changes) {
    const section = declaredSpec(next, c.name)?.section ?? "dependencies";
    next[section] = { ...(next[section] ?? {}), [c.name]: `^${c.to}` };
  }
  return next;
}

// Two fixes in the same major lines count as the same idea.
const keyOf = (changes: Change[]) =>
  changes.map((c) => `${c.name}@${semver.major(c.to)}`).sort().join("|");

// Cheapest-first search. npm's own resolver decides what counts as fixed.
export async function solveManifest(
  manifest: Manifest,
  deps: SolveDeps,
  opts: SolveOptions = {},
): Promise<SolveResult> {
  const maxDepth = opts.maxDepth ?? 3;
  const maxDetections = opts.maxDetections ?? 40;
  const maxSolutions = opts.maxSolutions ?? 3;
  const maxExtraChecks = opts.maxExtraChecks ?? 3;
  const timeLimitMs = opts.timeLimitMs ?? 120_000;
  const now = opts.now ?? Date.now;
  const started = now();
  let firstFoundAt = 0;
  let timedOut = false;

  const first = await deps.detect(manifest);
  if (first.status === "ok") return { status: "no-conflict" };
  if (first.status === "error") return { status: "error", message: first.message };
  if (first.status === "blocked") {
    return { status: "blocked", code: first.code, package: first.package, message: first.message };
  }

  const pending: { changes: Change[]; score: number }[] = [];
  const seen = new Set<string>();
  const solutions: Solution[] = [];
  const errors = new Set<string>();
  let detections = 1;

  const expand = async (parent: Change[], parentManifest: Manifest, conflict: Conflict) => {
    if (parent.length >= maxDepth) return;
    for (const change of await candidatesFor(conflict, parentManifest, deps.versions)) {
      if (parent.some((c) => c.name === change.name)) continue;
      const changes = [...parent, change];
      const key = keyOf(changes);
      if (seen.has(key)) continue;
      seen.add(key);
      pending.push({ changes, score: scoreFix({ changes }) });
    }
  };

  await expand([], manifest, first.conflict);

  while (pending.length && solutions.length < maxSolutions && detections < maxDetections) {
    // Good enough: the best fix is already found, so only a few more checks go to alternatives.
    if (solutions.length > 0 && detections - firstFoundAt >= maxExtraChecks) break;
    if (now() - started > timeLimitMs) {
      timedOut = true;
      break;
    }
    pending.sort((a, b) => a.score - b.score); // stable: ties keep insertion order
    const next = pending.shift()!;
    // A risky option (it lowers a package you chose by 2 or more major versions) is never
    // recommended, so once a safe fix exists it is not worth a full resolution to verify one.
    if (riskyReasons(next.changes).length > 0 && solutions.some((s) => riskyReasons(s.changes).length === 0)) continue;
    const changed = applyChanges(manifest, next.changes);
    detections++;
    const result = await deps.detect(changed);
    if (result.status === "ok") {
      if (solutions.length === 0) firstFoundAt = detections;
      solutions.push({ changes: next.changes, score: next.score });
    }
    else if (result.status === "conflict") await expand(next.changes, changed, result.conflict);
    else if (result.status === "blocked") errors.add("it needs a dependency from outside the npm registry");
    else if (result.status === "error") errors.add(result.message.split("\n")[0]);
  }

  return solutions.length
    ? { status: "solved", conflict: first.conflict, solutions, detections, manifest }
    : { status: "unsolved", conflict: first.conflict, detections, manifest, errors: [...errors].slice(0, 3), timedOut };
}

async function exists(path: string): Promise<boolean> {
  try {
    await access(path);
    return true;
  } catch {
    return false;
  }
}

// Reads the project, then uses npm's resolver and the real registry.
async function solveProjectUnguarded(projectDir: string, opts: SolveOptions = {}): Promise<SolveResult> {
  let manifest: Manifest;
  try {
    manifest = JSON.parse(await readFile(join(projectDir, "package.json"), "utf8"));
  } catch {
    return { status: "error", message: `Cannot read package.json in ${projectDir}` };
  }
  const lock = join(projectDir, "package-lock.json");
  const lockfile = (await exists(lock)) ? lock : undefined;
  return solveManifest(
    manifest,
    {
      detect: (m) =>
        detectManifest(m, {
          before: opts.before,
          lockfile,
          sources: opts.allowNonRegistry ? "root" : "none",
        }),
      versions: (name) => getVersions(name, { before: opts.before, includeDeprecated: true }),
    },
    opts,
  );
}

export type RefusedResult = { status: "refused"; findings: Finding[] };
export type ProjectResult = (SolveResult | RefusedResult) & { warnings?: string[] };

// The public entry point: refuse risky projects first, then solve.
export async function solveProject(projectDir: string, opts: SolveOptions = {}): Promise<ProjectResult> {
  let manifest: Manifest;
  try {
    manifest = JSON.parse(await readFile(join(projectDir, "package.json"), "utf8"));
  } catch {
    return { status: "error", message: `Cannot read package.json in ${projectDir}` };
  }
  const { findings, warnings } = checkManifest(manifest);
  const blocking = mustRefuse(findings, Boolean(opts.allowNonRegistry));
  if (blocking.length) return { status: "refused", findings: blocking, warnings };
  return { ...(await solveProjectUnguarded(projectDir, opts)), warnings };
}
