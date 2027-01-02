#!/usr/bin/env node
// Collects hold-out cases from public GitHub issues with a fixed, recorded selection rule.
//   node scripts/holdout-harvest.mjs [--dry-run] [--limit 15] [--since 2025-06-01]
// Run it from the repository root. FlowFix is never run here, so the choice of cases cannot
// depend on how FlowFix does on them.
import { spawnSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, writeFileSync, appendFileSync, mkdtempSync, rmSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { selectCandidates, slugFor } from "./holdout-harvest-lib.mjs";

const args = process.argv.slice(2);
const stop = (message) => {
  console.error("holdout-harvest: " + message);
  process.exit(2);
};
const value = (name, fallback) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : fallback;
};
const dry = args.includes("--dry-run");
const limit = Number(value("--limit", "15"));
const since = value("--since", "2025-06-01");
if (!Number.isInteger(limit) || limit < 1 || limit > 50) stop("--limit must be a whole number from 1 to 50");
if (!/^\d{4}-\d{2}-\d{2}$/.test(String(since)) || Number.isNaN(Date.parse(String(since)))) {
  stop("--since must look like 2025-06-01");
}
if (!existsSync("scripts/holdout-add.mjs")) stop("run this from the repository root");

const QUERY = 'ERESOLVE "Could not resolve dependency"';
const gh = (ghArgs) => spawnSync("gh", ghArgs, { encoding: "utf8", maxBuffer: 256 * 1024 * 1024, timeout: 120000 });

const search = gh([
  "search", "issues", QUERY,
  "--match", "body",
  "--created", `>=${since}`,
  "--sort", "created",
  "--order", "desc",
  "--limit", "100",
  "--json", "number,title,url,createdAt,repository,body",
]);
if (search.status !== 0) {
  stop("gh search failed (try: gh auth status): " + String(search.error?.message ?? search.stderr).slice(0, 300));
}
let issues;
try {
  issues = JSON.parse(search.stdout);
} catch {
  stop("gh did not return JSON");
}

const ROOT = "holdout";
mkdirSync(ROOT, { recursive: true });
const existing = new Set();
for (const name of readdirSync(ROOT)) {
  const file = join(ROOT, name, "case.json");
  if (!existsSync(file)) continue;
  try {
    existing.add(JSON.parse(readFileSync(file, "utf8")).source);
  } catch {
    // an unreadable case file is simply not counted as existing
  }
}
const me = String(gh(["api", "user", "--jq", ".login"]).stdout ?? "").trim();
const { chosen, skipped } = selectCandidates(issues, { limit, existing, excludeOwner: me });

console.log(`Returned ${issues.length} issues since ${since}. Chosen ${chosen.length} of the ${limit} wanted.`);
console.log("Skipped: " + JSON.stringify(skipped));
chosen.forEach((c, i) => {
  const repo = c.issue.repository?.nameWithOwner ?? "?";
  console.log(`${String(i + 1).padStart(2)}. ${repo}#${c.issue.number}  ${String(c.issue.createdAt).slice(0, 10)}  ${c.origin.padEnd(12)} ${c.key}`);
});
if (dry) {
  console.log("\nDry run: nothing was added.");
  process.exit(0);
}
if (chosen.length === 0) stop("nothing to add");

const work = mkdtempSync(join(tmpdir(), "ff-harvest-"));
const added = [];
try {
  for (const c of chosen) {
    const fromManifest = c.origin === "package.json";
    const file = join(work, fromManifest ? "manifest.json" : "report.txt");
    writeFileSync(file, fromManifest ? JSON.stringify(c.manifest, null, 2) : String(c.issue.body));
    const date = String(c.issue.createdAt).slice(0, 10);
    const run = spawnSync(process.execPath, ["scripts/holdout-add.mjs", slugFor(c.issue), file, date, c.issue.url], {
      encoding: "utf8",
      timeout: 400000,
    });
    const first = String(run.stdout ?? "").split("\n")[0] || String(run.stderr ?? "").split("\n")[0] || "no output";
    console.log(first);
    added.push(`- ${first} | ${c.issue.url} | ${c.origin} | ${c.key}`);
  }
} finally {
  rmSync(work, { recursive: true, force: true });
}

const selectionFile = join(ROOT, "SELECTION.md");
if (!existsSync(selectionFile)) writeFileSync(selectionFile, "# How the hold-out cases were chosen\n");
appendFileSync(
  selectionFile,
  [
    "",
    `## Round of ${new Date().toISOString().slice(0, 10)}`,
    `- Search: ${QUERY} in issue bodies, created since ${since}, newest first, first 100 results (${issues.length} returned).`,
    `- Rule: the body mentions ERESOLVE; a fenced package.json with at least 2 dependencies, or at least 2 root dependencies rebuilt from the log; no git, URL or file dependencies; at most 2 cases per conflicting pair and 3 per repository; the owner's own repositories and known cases skipped. The first ${limit} that pass are taken, and none is dropped afterwards.`,
    `- Only dependency sections are kept; names, authors, scripts and the like are not copied.`,
    `- Skipped: ${JSON.stringify(skipped)}`,
    ...added,
    "",
  ].join("\n"),
);
console.log(`\nAdded ${added.length} cases and recorded the selection in ${selectionFile}. FlowFix was not run.`);
