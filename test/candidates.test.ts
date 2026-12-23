import { describe, it, expect } from "vitest";
import { candidatesFor } from "../src/candidates.js";
import type { VersionInfo } from "../src/registry.js";
import type { Conflict } from "../src/types.js";

const info = (version: string, peers: Record<string, string> = {}, deprecated = false): VersionInfo => ({
  version,
  peerDependencies: peers,
  optionalPeers: [],
  deprecated,
});
const sourceOf = (registry: Record<string, VersionInfo[]>) => async (name: string) => registry[name] ?? [];
const conflict = (
  needer: { name: string; version: string },
  needed: { name: string; spec: string },
  current: { name: string; version: string },
): Conflict => ({ code: "ERESOLVE", needer, needed: { ...needed, type: "peer" }, current, fields: [] });

describe("candidatesFor", () => {
  it("keeps versions that are only available as deprecated and flags them (case 005)", async () => {
    const out = await candidatesFor(
      conflict(
        { name: "airbnb", version: "15.0.0" },
        { name: "eslint", spec: "^7.32.0 || ^8.2.0" },
        { name: "eslint", version: "9.17.0" },
      ),
      { devDependencies: { eslint: "9.17.0", airbnb: "15.0.0" } },
      sourceOf({
        eslint: [info("9.17.0"), info("8.57.1", {}, true), info("7.32.0", {}, true)],
        airbnb: [info("15.0.0", { eslint: "^7.32.0 || ^8.2.0" })],
      }),
    );
    expect(out.map((c) => c.to).sort()).toEqual(["7.32.0", "8.57.1"]);
    expect(out.every((c) => c.name === "eslint" && c.deprecated === true)).toBe(true);
  });

  it("prefers a healthy version over a deprecated one in the same major line", async () => {
    const out = await candidatesFor(
      conflict({ name: "a", version: "1.0.0" }, { name: "p", spec: "^2.0.0" }, { name: "p", version: "3.0.0" }),
      { dependencies: { p: "3.0.0", a: "1.0.0" } },
      sourceOf({
        p: [info("3.0.0"), info("2.1.0", {}, true), info("2.0.5")],
        a: [info("1.0.0", { p: "^2.0.0" })],
      }),
    );
    const forP = out.filter((c) => c.name === "p");
    expect(forP.map((c) => c.to)).toEqual(["2.0.5"]);
    expect(forP[0].deprecated).toBeUndefined();
  });

  it("never goes below the version the user chose for a package they wrote (case 006)", async () => {
    const out = await candidatesFor(
      conflict(
        { name: "plugin", version: "7.33.2" },
        { name: "eslint", spec: "^8" },
        { name: "eslint", version: "9.17.0" },
      ),
      { devDependencies: { eslint: "9.17.0", plugin: "7.33.2" } },
      sourceOf({
        plugin: [info("7.37.5", { eslint: "^9" }), info("7.33.2", { eslint: "^8" }), info("3.2.1", { eslint: ">=1" })],
        eslint: [info("9.17.0")],
      }),
    );
    const forPlugin = out.filter((c) => c.name === "plugin").map((c) => c.to);
    expect(forPlugin).toEqual(["7.37.5"]);
  });

  it("does propose an older version of a package the user did not write (case 001)", async () => {
    const out = await candidatesFor(
      conflict(
        { name: "common", version: "17.3.12" },
        { name: "core", spec: "17.3.12" },
        { name: "core", version: "16.2.12" },
      ),
      { dependencies: { host: "1.0.0" } },
      sourceOf({
        common: [
          info("17.3.12", { core: "17.3.12" }),
          info("16.2.12", { core: "16.2.12" }),
          info("15.2.10", { core: "15.2.10" }),
        ],
      }),
    );
    expect(out).toEqual([{ name: "common", from: null, to: "16.2.12", direct: false }]);
  });
});
