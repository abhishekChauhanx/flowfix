import { describe, it, expect } from "vitest";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { toConflict, describeConflict, detectConflict } from "../src/detect.js";

const fakeError = {
  code: "ERESOLVE",
  edge: {
    name: "react",
    spec: "^18.0.0",
    type: "peer",
    from: { name: "@testing-library/react", version: "13.4.0" },
  },
  current: { name: "react", version: "19.0.0" },
  currentEdge: { from: { name: "react-dom", version: "19.0.0" } },
};

describe("toConflict", () => {
  it("extracts who needs what", () => {
    expect(toConflict(fakeError)).toMatchObject({
      code: "ERESOLVE",
      needer: { name: "@testing-library/react", version: "13.4.0" },
      needed: { name: "react", spec: "^18.0.0", type: "peer" },
      current: { name: "react", version: "19.0.0" },
      currentNeeder: { name: "react-dom", version: "19.0.0" },
    });
  });

  it("survives a sparse error", () => {
    const c = toConflict({ code: "ERESOLVE" });
    expect(c.needer).toBeUndefined();
    expect(describeConflict(c)).toContain("details not available");
  });
});

describe("describeConflict", () => {
  it("writes one readable sentence", () => {
    expect(describeConflict(toConflict(fakeError))).toBe(
      "@testing-library/react@13.4.0 needs react ^18.0.0 (peer), but react@19.0.0 is already in the tree.",
    );
  });
});

describe("detectConflict (offline)", () => {
  it("reports ok for a project with no dependencies", async () => {
    const dir = mkdtempSync(join(tmpdir(), "pf-empty-"));
    writeFileSync(join(dir, "package.json"), JSON.stringify({ name: "x", version: "1.0.0" }));
    expect(await detectConflict(dir)).toEqual({ status: "ok" });
  });

  it("reports an error for a folder with no package.json", async () => {
    const dir = mkdtempSync(join(tmpdir(), "pf-none-"));
    const result = await detectConflict(dir);
    expect(result.status).toBe("error");
  });
});
