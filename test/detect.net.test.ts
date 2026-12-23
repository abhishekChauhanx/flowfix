import { describe, it, expect } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { detectConflict, describeConflict } from "../src/detect.js";

const casesDir = fileURLToPath(new URL("../cases/", import.meta.url));
const names = readdirSync(casesDir).filter((n) => /^\d{3}-/.test(n)).sort();
const explained: string[] = [];

describe.skipIf(!process.env.PEERFIX_NET)("detector on the real cases (needs internet)", () => {
  for (const name of names) {
    it(`${name} is detected as a conflict`, { timeout: 240000 }, async () => {
      const dir = join(casesDir, name);
      const meta = JSON.parse(readFileSync(join(dir, "case.json"), "utf8"));
      const result = await detectConflict(dir, meta.before ? { before: new Date(meta.before) } : {});
      expect(result.status).toBe("conflict");
      if (result.status === "conflict") {
        const sentence = describeConflict(result.conflict);
        console.log(`${name}: ${sentence}`);
        if (result.conflict.needer && result.conflict.needed) explained.push(name);
      }
    });
  }

  it("explains who needs what for at least 14 of the 17 cases", () => {
    expect(explained.length).toBeGreaterThanOrEqual(14);
  });
});
