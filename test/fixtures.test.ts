import { describe, it, expect } from "vitest";
import { readdirSync, readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

// Offline check that every saved failing case is well formed.
const casesDir = fileURLToPath(new URL("../cases/", import.meta.url));
const names = readdirSync(casesDir).filter((n) => /^\d{3}-/.test(n)).sort();

describe("fixture corpus", () => {
  it("has at least 15 cases", () => {
    expect(names.length).toBeGreaterThanOrEqual(15);
  });

  for (const name of names) {
    it(`${name} is well formed`, () => {
      const dir = join(casesDir, name);
      expect(existsSync(join(dir, "package.json"))).toBe(true);
      const meta = JSON.parse(readFileSync(join(dir, "case.json"), "utf8"));
      expect(meta).toHaveProperty("title");
      expect(meta).toHaveProperty("type");
      expect(typeof meta.fixVerified).toBe("boolean");
    });
  }
});
