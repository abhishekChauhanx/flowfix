#!/usr/bin/env node
// Runs the BUILT FlowFix on every case of a folder and writes a results file.
//   node scripts/holdout-run.mjs [folder=holdout] [--out FILE]
// Each fix is re-checked independently: the changed package.json must install with a strict dry run.
import { existsSync, readdirSync, readFileSync, writeFileSync, mkdtempSync, copyFileSync, rmSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { wilson, percent, classify, diffManifests, describeChange, mdCell } from "./holdout-lib.mjs";

const args = process.argv.slice(2);
const outIndex = args.indexOf("--out");
const skip = outIndex >= 0 ? outIndex + 1 : -1;
const dir = args.find((a, i) => !a.startsWith("--") && i !== skip) ?? "holdout";
const outFile = outIndex >= 0 ? args[outIndex + 1] : join(dir, "RESULTS.md");

const CLI = resolve("dist/cli.js");
if (!existsSync(CLI)) {
  console.error("holdout-run: build first (npm run build)");
  process.exit(2);
}
if (!existsSync(dir)) {
  console.error("holdout-run: no such folder: " + dir);
  process.exit(2);
}

const git = (...a) => (spawnSync("git", a, { encoding: "utf8" }).stdout ?? "").trim();
const commit = git("rev-parse", "--short", "HEAD");
const dirty = git("status", "--porcelain", "--", "src", "package.json", "package-lock.json") !== "";
const npmVersion = spawnSync("npm", ["-v"], { encoding: "utf8" }).stdout.trim();
const today = new Date().toISOString().slice(0, 10);

const names = readdirSync(dir)
  .filter((n) => /^\d{3}-/.test(n) && existsSync(join(dir, n, "case.json")))
  .sort();
if (names.length === 0) {
  console.error("holdout-run: no cases in " + dir);
  process.exit(2);
}

const rows = [];
for (const name of names) {
  const caseDir = join(dir, name);
  const meta = JSON.parse(readFileSync(join(caseDir, "case.json"), "utf8"));
  const source = (meta.source ?? "dev set") + (String(meta.origin ?? "").startsWith("reconstructed") ? " (reconstructed from the log)" : "");
  if (meta.reproduces === false) {
    console.log(`${name} ... not reproducible with npm itself (${meta.reproduceNote ?? "?"})`);
    rows.push({ name, outcome: "not-reproducible", verified: "-", changes: meta.reproduceNote ?? "", seconds: 0, source });
    continue;
  }
  const manifestFile = existsSync(join(caseDir, "manifest.json")) ? "manifest.json" : "package.json";
  const lockFile = ["lock.json", "package-lock.json"].find((f) => existsSync(join(caseDir, f)));
  const before = meta.before ?? null;
  const work = mkdtempSync(join(tmpdir(), "ff-holdout-"));
  try {
    const original = readFileSync(join(caseDir, manifestFile), "utf8");
    writeFileSync(join(work, "package.json"), original);
    if (lockFile) copyFileSync(join(caseDir, lockFile), join(work, "package-lock.json"));
    process.stdout.write(`${name} ... `);
    const started = Date.now();
    const run = spawnSync(
      process.execPath,
      [CLI, "fix", "--path", work, ...(before ? ["--before", before] : []), "--apply"],
      { encoding: "utf8", timeout: 300000, env: { ...process.env, CI: "1" } },
    );
    const seconds = (Date.now() - started) / 1000;
    const text = (run.stdout ?? "") + (run.stderr ?? "");
    const outcome = classify(run.status, text);
    let verified = "-";
    let changes = "";
    if (outcome === "fix") {
      const list = diffManifests(JSON.parse(original), JSON.parse(readFileSync(join(work, "package.json"), "utf8")));
      changes = list.map(describeChange).join("; ");
      const check = spawnSync(
        "npm",
        ["install", "--dry-run", "--ignore-scripts", "--no-audit", "--no-fund", ...(before ? [`--before=${before}`] : [])],
        { cwd: work, encoding: "utf8", timeout: 300000, env: { ...process.env, CI: "1" } },
      );
      verified = list.length > 0 && check.status === 0 ? "yes" : "NO";
    } else if (text.includes("time limit")) {
      changes = "stopped at the time limit";
    }
    console.log(outcome + (verified === "-" ? "" : ` (strict check: ${verified})`) + ` ${seconds.toFixed(0)}s`);
    rows.push({ name, outcome, verified, changes, seconds, source });
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

const ran = rows.filter((r) => r.outcome !== "not-reproducible");
const notRepro = rows.length - ran.length;
const count = (o) => ran.filter((r) => r.outcome === o).length;
const verified = ran.filter((r) => r.verified === "yes").length;
const failedCheck = ran.filter((r) => r.outcome === "fix" && r.verified === "NO").length;
const [lo, hi] = wilson(verified, ran.length);

const summary = [
  `Cases in the folder: ${rows.length} (${notRepro} not reproducible with npm itself, left out of the rate)`,
  `Run: ${ran.length}`,
  `Verified fix (strict dry-run check): ${verified} of ${ran.length}` +
    (ran.length ? ` (${percent(verified / ran.length)}; 95% interval ${percent(lo)} to ${percent(hi)})` : ""),
  `FlowFix reported a fix that failed the strict check: ${failedCheck}`,
  `Only a risky option (it lowers a package you chose by 2 or more majors): ${count("risky-only")}`,
  `No verified fix found: ${count("no-fix")}`,
  `npm failed but FlowFix found no conflict: ${count("no-conflict")}`,
  `Refused or blocked: ${count("refused")}`,
  `Error, timeout or other: ${count("error") + count("timeout") + count("other")}`,
];

const md = [
  `# Results for ${dir}`,
  "",
  `- Date: ${today}`,
  `- FlowFix commit: ${commit}${dirty ? " (UNCOMMITTED CHANGES in the source: these results are not attributable to a commit)" : " (clean)"}`,
  `- Node ${process.version}, npm ${npmVersion}`,
  "",
  "## Summary",
  "",
  ...summary.map((s) => "- " + s),
  "",
  "## Cases",
  "",
  "| Case | Outcome | Strict check | Changes | Seconds | Source |",
  "|---|---|---|---|---|---|",
  ...rows.map(
    (r) => `| ${r.name} | ${r.outcome} | ${r.verified} | ${mdCell(r.changes)} | ${r.seconds.toFixed(0)} | ${mdCell(r.source)} |`,
  ),
  "",
].join("\n");

writeFileSync(outFile, md);
console.log("\n" + summary.join("\n"));
console.log(`\nWritten to ${outFile}`);
if (dirty) console.log("WARNING: the source has uncommitted changes; commit or stash them before a real hold-out run.");
