import { readdirSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { join } from "node:path";

const rows = ["| Case | Still fails? | Fix verified | Type |", "|---|---|---|---|"];
let total = 0, fails = 0, fixable = 0;
const types = {};

for (const name of readdirSync("cases").sort()) {
  const dir = join("cases", name);
  if (!existsSync(join(dir, "package.json"))) continue;
  total++;
  const meta = existsSync(join(dir, "case.json"))
    ? JSON.parse(readFileSync(join(dir, "case.json"), "utf8")) : {};
  const args = ["install", "--dry-run", "--ignore-scripts", "--no-audit", "--no-fund"];
  if (meta.before) args.push(`--before=${meta.before}`);
  process.stdout.write(`Checking ${name} ... `);
  const r = spawnSync("npm", args, {
    cwd: dir, encoding: "utf8", shell: process.platform === "win32", timeout: 240000,
  });
  const out = (r.stdout || "") + (r.stderr || "");
  const failed = r.status !== 0 && out.includes("ERESOLVE");
  console.log(failed ? "fails (good)" : "does NOT fail");
  if (failed) fails++;
  if (failed && meta.fixVerified) fixable++;
  const t = meta.type ?? "?";
  types[t] = (types[t] || 0) + (failed ? 1 : 0);
  writeFileSync(join(dir, "error.txt"), out);
  rows.push(`| ${name} | ${failed ? "YES" : "NO"} | ${meta.fixVerified ? "YES" : "NO"} | ${t} |`);
}

rows.push("", `Total cases: ${total}`, `Still fail with ERESOLVE: ${fails}`,
  `Fixable (known fix verified): ${fixable}`, "", "Failing cases by type: " + JSON.stringify(types));
writeFileSync("notes/results.md", rows.join("\n"));
console.log("\n" + rows.join("\n"));
