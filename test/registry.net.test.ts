import { describe, it, expect } from "vitest";
import { getVersions } from "../src/registry.js";

describe.skipIf(!process.env.PEERFIX_NET)("registry client (needs internet)", () => {
  it("reads real peer ranges for @angular/common", { timeout: 120000 }, async () => {
    const v = await getVersions("@angular/common");
    expect(v.length).toBeGreaterThan(50);
    const at = (x: string) => v.find((i) => i.version === x)?.peerDependencies["@angular/core"];
    expect(at("16.2.12")).toBe("16.2.12");
    expect(at("17.3.12")).toBe("17.3.12");
  });

  it("supports a cutoff date", { timeout: 120000 }, async () => {
    const v = await getVersions("react", { before: new Date("2021-01-01") });
    expect(v[0]?.version).toBe("17.0.1");
  });
});
