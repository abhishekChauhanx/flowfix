#!/usr/bin/env node
// Adds a REAL bug-report case to holdout/ and checks that npm itself reproduces the failure.
//   node scripts/holdout-add.mjs <slug> <package.json> <YYYY-MM-DD report date> <issue url> [known fix from the thread]
// The case is kept even if it does not reproduce; it is then counted as not reproducible.
import { existsSync, readdirSync, readFileSync, writeFileSync, mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { rootDependenciesFromLog, hasRootDependencies } from "./holdout-lib.mjs";

const [slug, manifestPath, date, url, ...fix] = process.argv.slice(2);
const stop = (m) => {
  console.error("holdout-add: " + m);
  process.exit(2);
};

if (!slug || !manifestPath || !date || !url) {
  stop("usage: node scripts/holdout-add.mjs <slug> <package.json> <YYYY-MM-DD> <issue-url> [known fix from the thread]");
}
if (!/^[a-z0-9][a-z0-9-]*$/.test(slug)) stop("slug: lower-case letters, digits and dashes only");
if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(date))) stop("date must look like 2025-03-14");
if (Date.parse(date) > Date.now()) stop("that date is in the future");
if (!/^https:\/\/\S+$/.test(url)) stop("the source must be an https link");
if (!existsSync(manifestPath)) stop("no such file: " + manifestPath);
const raw = readFileSync(manifestPath, "utf8");
const fromLog = /\.(log|txt)$/i.test(manifestPath);
let text = raw;
if (fromLog) {
  const rebuilt = rootDependenciesFromLog(raw);
  if (!hasRootDependencies(rebuilt)) stop('no lines ending with "from the root project" were found in that log');
  text = JSON.stringify(rebuilt, null, 2) + "\n";
} else {
  try {
    JSON.parse(raw);
  } catch {
    stop("that file is not valid JSON");
  }
}

const ROOT = "holdout";
mkdirSync(ROOT, { recursive: true });
const taken = readdirSync(ROOT).map((n) => parseInt(n, 10)).filter(Number.isFinite);
const id = String(Math.max(0, ...taken) + 1).padStart(3, "0");
const dir = join(ROOT, `${id}-${slug}`);
const npmVersion = spawnSync("npm", ["-v"], { encoding: "utf8" }).stdout.trim();

// Reproduce with npm itself (not FlowFix), as the registry looked on the report date.
const work = mkdtempSync(join(tmpdir(), "ff-holdout-add-"));
let reproduces = false;
let note = "";
try {
  writeFileSync(join(work, "package.json"), text);
  const r = spawnSync(
    "npm",
    ["install", "--dry-run", "--ignore-scripts", "--no-audit", "--no-fund", `--before=${date}`],
    { cwd: work, encoding: "utf8", timeout: 300000, env: { ...process.env, CI: "1" } },
  );
  const out = (r.stdout ?? "") + (r.stderr ?? "");
  if (r.status !== 0 && out.includes("ERESOLVE")) {
    reproduces = true;
    note = "ERESOLVE";
  } else if (r.status === 0) {
    note = "npm installs it without a conflict";
  } else {
    note = (out.split("\n").find((l) => l.startsWith("npm error code")) ?? "npm failed").slice(0, 120);
  }
} finally {
  rmSync(work, { recursive: true, force: true });
}

mkdirSync(dir);
writeFileSync(join(dir, "manifest.json"), text); // not package.json, so dependency scanners ignore it
writeFileSync(
  join(dir, "case.json"),
  JSON.stringify(
    {
      id,
      slug,
      source: url,
      reportDate: date,
      before: date,
      knownFix: fix.join(" "),
      addedAt: new Date().toISOString().slice(0, 10),
      npm: npmVersion,
      origin: fromLog ? "reconstructed from the error log (only the packages npm listed)" : "package.json from the report",
      reproduces,
      reproduceNote: note,
    },
    null,
    2,
  ) + "\n",
);
console.log(`${id}-${slug}: ${reproduces ? "reproduces (ERESOLVE)" : "does NOT reproduce: " + note}`);
console.log("Kept either way. Do not edit the manifest, and do not tune FlowFix on this case.");
