import { describe, it, expect } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { solveProject } from "../src/solve.js";
import { describeChange } from "../src/report.js";

const casesDir = fileURLToPath(new URL("../cases/", import.meta.url));
const names = readdirSync(casesDir).filter((n) => /^\d{3}-/.test(n)).sort();
const solvedFixable: string[] = [];
let fixable = 0;

describe.skipIf(!process.env.PEERFIX_NET)("solver on the real cases (needs internet)", () => {
  for (const name of names) {
    const dir = join(casesDir, name);
    const meta = JSON.parse(readFileSync(join(dir, "case.json"), "utf8"));
    it(`${name}: ${meta.title}`, { timeout: 300000 }, async () => {
      const r = await solveProject(dir, meta.before ? { before: new Date(meta.before) } : {});
      const best = r.status === "solved" ? r.solutions[0] : undefined;
      console.log(
        `${name} [known fix: ${meta.knownFix || "none"}] -> ${r.status}` +
          (best ? ` | ${best.changes.map(describeChange).join("; ")} (score ${best.score})` : ""),
      );
      if (meta.fixVerified) {
        fixable++;
        if (best) solvedFixable.push(name);
      }
      expect(["solved", "unsolved"]).toContain(r.status);
    });
  }

  it("solves most of the fixable cases", () => {
    console.log(`Solved ${solvedFixable.length} of ${fixable} fixable cases`);
    expect(solvedFixable.length).toBeGreaterThanOrEqual(15);
  });
});
