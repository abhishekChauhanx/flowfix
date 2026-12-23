import { describe, it, expect } from "vitest";
import { scoreChange, scoreFix, rankFixes } from "../src/score.js";
import type { Change, Fix } from "../src/types.js";

const ch = (name: string, from: string | null, to: string, direct = true): Change =>
  ({ name, from, to, direct });
const fix = (...changes: Change[]): Fix => ({ changes });

describe("scoring", () => {
  it("costs nothing when nothing changes", () => {
    expect(scoreChange(ch("a", "1.0.0", "1.0.0"))).toBe(0);
  });

  it("prefers upgrading the old plugin over downgrading the user's ESLint (case 006)", () => {
    const upgradePlugin = fix(ch("eslint-plugin-react", "7.33.2", "^7.37.0"));
    const downgradeEslint = fix(ch("eslint", "9.17.0", "^8.57.1"));
    expect(scoreFix(upgradePlugin)).toBeLessThan(scoreFix(downgradeEslint));
  });

  it("prefers fewer changes", () => {
    const one = fix(ch("a", "1.0.0", "1.0.1"));
    const two = fix(ch("a", "1.0.0", "1.0.1"), ch("b", "1.0.0", "1.0.1"));
    expect(scoreFix(one)).toBeLessThan(scoreFix(two));
  });

  it("treats adding a new package as cheaper than a major upgrade", () => {
    expect(scoreChange(ch("x", null, "1.0.0"))).toBeLessThan(scoreChange(ch("y", "1.0.0", "2.0.0")));
  });

  it("is gentler on downgrading a package the user did not choose", () => {
    const indirect = scoreChange(ch("z", "2.0.0", "1.0.0", false));
    const direct = scoreChange(ch("z", "2.0.0", "1.0.0", true));
    expect(indirect).toBeLessThan(direct);
  });

  it("ranks the lowest score first", () => {
    const cheap = fix(ch("a", "1.0.0", "1.0.1"));
    const costly = fix(ch("b", "1.0.0", "2.0.0"));
    expect(rankFixes([costly, cheap])[0]).toBe(cheap);
  });
});

describe("major distance", () => {
  it("prefers the smaller major jump", () => {
    expect(scoreChange(ch("p", "3.1.0", "4.0.0"))).toBeLessThan(scoreChange(ch("p", "3.1.0", "5.0.0")));
  });
});

describe("deprecated versions", () => {
  it("cost more than the same change to a healthy version", () => {
    const healthy = ch("a", "1.0.0", "2.0.0");
    expect(scoreChange({ ...healthy, deprecated: true })).toBeGreaterThan(scoreChange(healthy));
  });
});
