// Pure helpers for collecting hold-out cases from GitHub issues (no network, no files).
import { rootDependenciesFromLog } from "./holdout-lib.mjs";

const TICKS = "`".repeat(3);
const DEP_SECTIONS = ["dependencies", "devDependencies", "optionalDependencies"];
const KEEP = [...DEP_SECTIONS, "peerDependencies", "peerDependenciesMeta", "overrides"];
const MAX_DEPS = 300;

export function countDeps(manifest) {
  return DEP_SECTIONS.reduce((n, s) => {
    const deps = manifest && manifest[s];
    return n + (deps && typeof deps === "object" ? Object.keys(deps).length : 0);
  }, 0);
}

// The contents of the fenced code blocks of a markdown text (read without a regular expression).
export function codeBlocks(body) {
  const parts = String(body ?? "").split(TICKS);
  const blocks = [];
  for (let i = 1; i < parts.length; i += 2) {
    const newline = parts[i].indexOf("\n");
    blocks.push(newline >= 0 ? parts[i].slice(newline + 1) : parts[i]);
  }
  return blocks;
}

// The first fenced block that is a package.json with at least two dependencies.
export function extractManifest(body) {
  for (const block of codeBlocks(body)) {
    const text = block.trim();
    if (!text.startsWith("{")) continue;
    let parsed;
    try {
      parsed = JSON.parse(text);
    } catch {
      continue;
    }
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed) && countDeps(parsed) >= 2) return parsed;
  }
  return null;
}

// Only what npm needs to resolve. Authors, emails, scripts and the like are never copied.
export function sanitizeManifest(manifest) {
  const clean = { name: "case", version: "1.0.0" };
  for (const key of KEEP) {
    const value = manifest && manifest[key];
    if (value && typeof value === "object" && !Array.isArray(value)) clean[key] = JSON.parse(JSON.stringify(value));
  }
  return clean;
}

const NON_REGISTRY =
  /:\/\/|^(?:file|link|git|github|gitlab|bitbucket|workspace|portal):|^(?:\.\.?\/|\/|~\/)|^[\w.-]+\/[\w.-]+/;

// True when a dependency comes from somewhere other than the npm registry (FlowFix refuses those).
export function hasNonRegistrySpec(manifest) {
  for (const section of DEP_SECTIONS) {
    for (const spec of Object.values((manifest && manifest[section]) ?? {})) {
      if (typeof spec !== "string" || NON_REGISTRY.test(spec)) return true;
    }
  }
  return false;
}

// "react<-some-lib": which package's peer requirement is the first one that cannot be met.
export function conflictKey(body) {
  const text = String(body ?? "").replace(/\u001b\[[0-9;]*m/g, "");
  const at = text.indexOf("Could not resolve dependency");
  if (at < 0) return null;
  const m = /peer\s+(\S+)@"[^"]*"\s+from\s+(\S+)@/.exec(text.slice(at));
  return m ? `${m[1]}<-${m[2]}` : null;
}

export function slugFor(issue) {
  const repo = String(issue?.repository?.nameWithOwner ?? "repo").toLowerCase().replace(/[^a-z0-9]+/g, "-");
  const slug = `${repo}-${issue?.number}`.replace(/^-+/, "").slice(0, 60).replace(/-+$/, "");
  return slug || `issue-${issue?.number}`;
}

// The fixed selection rule. Newest issues first; the first ones that pass are taken, none dropped later.
export function selectCandidates(issues, { limit = 15, existing = new Set(), excludeOwner = "" } = {}) {
  const skipped = { own: 0, existing: 0, noError: 0, fewDeps: 0, tooMany: 0, nonRegistry: 0, sameCause: 0, repoLimit: 0 };
  const perKey = new Map();
  const perRepo = new Map();
  const chosen = [];
  const sorted = [...issues].sort((a, b) =>
    a.createdAt === b.createdAt ? b.number - a.number : a.createdAt < b.createdAt ? 1 : -1,
  );
  for (const issue of sorted) {
    if (chosen.length >= limit) break;
    const body = String(issue.body ?? "");
    const repo = String(issue.repository?.nameWithOwner ?? "");
    if (excludeOwner && repo.toLowerCase().startsWith(excludeOwner.toLowerCase() + "/")) {
      skipped.own++;
      continue;
    }
    if (existing.has(issue.url)) {
      skipped.existing++;
      continue;
    }
    if (!body.includes("ERESOLVE")) {
      skipped.noError++;
      continue;
    }
    const real = extractManifest(body);
    const manifest = sanitizeManifest(real ?? rootDependenciesFromLog(body));
    const deps = countDeps(manifest);
    if (deps < 2) {
      skipped.fewDeps++;
      continue;
    }
    if (deps > MAX_DEPS) {
      skipped.tooMany++;
      continue;
    }
    if (hasNonRegistrySpec(manifest)) {
      skipped.nonRegistry++;
      continue;
    }
    const key = conflictKey(body) ?? `repo:${repo}`;
    if ((perKey.get(key) ?? 0) >= 2) {
      skipped.sameCause++;
      continue;
    }
    if ((perRepo.get(repo) ?? 0) >= 3) {
      skipped.repoLimit++;
      continue;
    }
    perKey.set(key, (perKey.get(key) ?? 0) + 1);
    perRepo.set(repo, (perRepo.get(repo) ?? 0) + 1);
    chosen.push({ issue, manifest, origin: real ? "package.json" : "log", key });
  }
  return { chosen, skipped };
}
