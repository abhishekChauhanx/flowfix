import { describe, it, expect } from "vitest";
import { deprecatedNotes } from "../src/report.js";

describe("deprecatedNotes", () => {
  it("mentions only the deprecated targets", () => {
    const notes = deprecatedNotes([
      { name: "eslint", from: "9.17.0", to: "8.57.1", direct: true, deprecated: true },
      { name: "other", from: "1.0.0", to: "1.0.1", direct: true },
    ]);
    expect(notes).toHaveLength(1);
    expect(notes[0]).toContain("eslint@8.57.1");
  });
});
