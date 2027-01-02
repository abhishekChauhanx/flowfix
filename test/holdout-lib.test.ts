import { describe, it, expect } from "vitest";
import { wilson, percent, classify, diffManifests, lowersMajor, describeChange } from "../scripts/holdout-lib.mjs";

describe("wilson", () => {
  it("gives a wide interval for a small sample", () => {
    const [lo, hi] = wilson(8, 10);
    expect(lo).toBeCloseTo(0.49, 2);
    expect(hi).toBeCloseTo(0.943, 2);
  });

  it("stays inside 0 and 1 and handles no data", () => {
    const [lo, hi] = wilson(10, 10);
    expect(lo).toBeCloseTo(0.72, 2);
    expect(hi).toBeLessThanOrEqual(1);
    expect(wilson(0, 0)).toEqual([0, 1]);
    expect(wilson(0, 10)[0]).toBe(0);
  });

  it("formats a percentage", () => {
    expect(percent(0.8)).toBe("80%");
    expect(percent(0.4902)).toBe("49%");
  });
});

describe("classify", () => {
  it.each([
    [0, "Conflict found\nBest fix (verified with a dry-run install, 1 change):", "fix"],
    [0, "No conflict found. Nothing to fix.", "no-conflict"],
    [1, "No recommended fix.\nThe only option that installs would be risky:", "risky-only"],
    [1, "No verified fix found (3 combinations checked).", "no-fix"],
    [2, "FlowFix did not analyse this project", "refused"],
    [3, "flowfix: unexpected error: boom", "error"],
    [null, "", "timeout"],
    [7, "anything", "other"],
  ])("exit %s with %j is %s", (status, text, expected) => {
    expect(classify(status as number | null, text as string)).toBe(expected);
  });
});

describe("diffManifests and describeChange", () => {
  it("lists changed, removed and added packages", () => {
    const before = { dependencies: { a: "1.0.0", b: "^2" }, devDependencies: { c: "3" } };
    const after = { dependencies: { a: "^1.2.0" }, devDependencies: { c: "3", d: "^1" } };
    expect(diffManifests(before, after)).toEqual([
      { name: "a", from: "1.0.0", to: "^1.2.0" },
      { name: "b", from: "^2", to: null },
      { name: "d", from: null, to: "^1" },
    ]);
  });

  it("flags a lowered major version, and nothing else", () => {
    expect(lowersMajor({ name: "eslint", from: "9.17.0", to: "^8.57.1" })).toBe(true);
    expect(lowersMajor({ name: "x", from: "^7.33.2", to: "^7.37.5" })).toBe(false);
    expect(lowersMajor({ name: "x", from: null, to: "^1" })).toBe(false);
    expect(lowersMajor({ name: "x", from: "^1", to: null })).toBe(false);
    expect(describeChange({ name: "eslint", from: "9.17.0", to: "^8.57.1" })).toBe("eslint: 9.17.0 -> ^8.57.1 [lowers]");
    expect(describeChange({ name: "p", from: null, to: "^1.0.0" })).toBe("p: (new) -> ^1.0.0");
  });

  it("copes with an empty manifest", () => {
    expect(diffManifests(undefined, {})).toEqual([]);
  });
});

import { mdCell } from "../scripts/holdout-lib.mjs";

describe("mdCell", () => {
  it("escapes pipes", () => {
    expect(mdCell("a|b")).toBe("a\\|b");
  });

  it("escapes backslashes first, so a backslash before a pipe cannot cancel the escape", () => {
    expect(mdCell("a\\|b")).toBe("a\\\\\\|b");
    expect(mdCell("a\\b")).toBe("a\\\\b");
  });

  it("flattens line breaks and accepts non-strings", () => {
    expect(mdCell("a\nb")).toBe("a b");
    expect(mdCell("a\r\nb")).toBe("a b");
    expect(mdCell(5)).toBe("5");
    expect(mdCell(null)).toBe("null");
  });
});
