import Arborist from "@npmcli/arborist";
import { mkdtempSync, copyFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const [dir, before, ...names] = process.argv.slice(2);
const variants = {
  "plain (as today)": {},
  "update only named packages": { update: { names } },
  "update everything": { update: { all: true } },
};

for (const [label, opts] of Object.entries(variants)) {
  const sandbox = mkdtempSync(join(tmpdir(), "pf-probe-"));
  copyFileSync(join(dir, "package.json"), join(sandbox, "package.json"));
  copyFileSync(join(dir, "package-lock.json"), join(sandbox, "package-lock.json"));
  const arb = new Arborist({ path: sandbox, ignoreScripts: true, audit: false, fund: false,
    ...(before ? { before: new Date(before) } : {}) });
  try {
    const tree = await arb.buildIdealTree(opts);
    const v = (n) => tree.children.get(n)?.version;
    console.log(`${label}: OK | eslint ${v("eslint")}, @eslint/js ${v("@eslint/js")}, typescript-eslint ${v("typescript-eslint")} | ${tree.children.size} packages`);
  } catch (e) {
    console.log(`${label}: ${e.code ?? "ERROR"} ${String(e.message).split("\n")[0]}`);
  } finally {
    rmSync(sandbox, { recursive: true, force: true });
  }
}
