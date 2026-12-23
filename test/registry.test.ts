import { describe, it, expect } from "vitest";
import { toVersionInfos } from "../src/registry.js";

const doc = {
  versions: {
    "1.0.0": { peerDependencies: { react: "^17" } },
    "1.1.0": {
      peerDependencies: { react: "^18" },
      peerDependenciesMeta: { react: { optional: true } },
    },
    "2.0.0-beta.1": {},
    "2.0.0": { deprecated: "use 3", peerDependencies: { react: "^18" } },
    "not-a-version": {},
  },
  time: {
    "1.0.0": "2023-01-01T00:00:00.000Z",
    "1.1.0": "2024-01-01T00:00:00.000Z",
    "2.0.0": "2025-01-01T00:00:00.000Z",
  },
};

const versions = (list: { version: string }[]) => list.map((v) => v.version);

describe("toVersionInfos", () => {
  it("skips prereleases, deprecated and invalid versions, newest first", () => {
    expect(versions(toVersionInfos(doc))).toEqual(["1.1.0", "1.0.0"]);
  });

  it("can include deprecated versions", () => {
    expect(versions(toVersionInfos(doc, { includeDeprecated: true }))).toEqual([
      "2.0.0",
      "1.1.0",
      "1.0.0",
    ]);
  });

  it("only keeps versions published before a date", () => {
    expect(versions(toVersionInfos(doc, { before: new Date("2023-06-01") }))).toEqual(["1.0.0"]);
  });

  it("reads peer ranges and optional peers", () => {
    const v = toVersionInfos(doc).find((x) => x.version === "1.1.0");
    expect(v?.peerDependencies).toEqual({ react: "^18" });
    expect(v?.optionalPeers).toEqual(["react"]);
  });

  it("returns nothing for a date filter when publish times are missing", () => {
    expect(toVersionInfos({ versions: { "1.0.0": {} } }, { before: new Date() })).toEqual([]);
  });

  it("survives an empty document", () => {
    expect(toVersionInfos({})).toEqual([]);
  });
});
