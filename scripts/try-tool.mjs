import { readdirSync, existsSync, readFileSync, writeFileSync, appendFileSync,
         mkdirSync, mkdtempSync, cpSync, rmSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";

const TOOLS = JSON.parse(readFileSync("scripts/tools.json", "utf8"));
const [toolName, ...only] = process.argv.slice(2);
const tool = TOOLS[toolName];
if (!tool) {
  console.error("usage: node scripts/try-tool.mjs <" + Object.keys(TOOLS).join("|") + "> [case numbers]");
  process.exit(2);
}

const BASE = "--ignore-scripts --no-audit --no-fund";
const run = (cmd, cwd, ms = 300000) =>
  spawnSync(cmd, { cwd, shell: true, encoding: "utf8", timeout: ms, input: "",
                   env: { ...process.env, CI: "1" } });

mkdirSync("notes/runs", { recursive: true });
const names = readdirSync("cases").sort()
  .filter((n) => !only.length || only.some((p) => n.startsWith(p)));

for (const name of names) {
  const src = join("cases", name);
  const meta = JSON.parse(readFileSync(join(src, "case.json"), "utf8"));
  const before = meta.before ?? "2026-12-21";
  process.env.PEERFIX_BEFORE = before;
  process.stdout.write(`${toolName} on ${name} ... `);

  const work = mkdtempSync(join(tmpdir(), "pf-"));
  cpSync(src, work, { recursive: true });
  rmSync(join(work, "error.txt"), { force: true });
  const origPkg = readFileSync(join(work, "package.json"), "utf8");

  if (tool.install) run(`npm install --legacy-peer-deps ${BASE} --before=${before}`, work);
  const t = run(tool.cmd, work);
  writeFileSync(join("notes/runs", `${name}__${toolName}.txt`),
    `exit ${t.status}\n` + (t.stdout || "") + (t.stderr || ""));

  const newPkg = readFileSync(join(work, "package.json"), "utf8");
  writeFileSync(join("notes/runs", `${name}__${toolName}.package.json`), newPkg);
  const changed = newPkg !== origPkg;

  // Strict check: only the tool's package.json (plus the original lockfile, if any)
  const ver = mkdtempSync(join(tmpdir(), "pfv-"));
  writeFileSync(join(ver, "package.json"), newPkg);
  if (existsSync(join(src, "package-lock.json")))
    cpSync(join(src, "package-lock.json"), join(ver, "package-lock.json"));
  const v = run(`npm install --dry-run ${BASE} --before=${before}`, ver, 240000);

  const outcome = !changed ? "NO-FIX" : v.status === 0 ? "VERIFIED" : "BAD-FIX";
  appendFileSync("notes/runs.jsonl",
    JSON.stringify({ case: name, tool: toolName, outcome, toolExit: t.status, changed }) + "\n");
  console.log(outcome);
  rmSync(work, { recursive: true, force: true });
  rmSync(ver, { recursive: true, force: true });
}
