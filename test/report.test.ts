import { describe, it, expect } from "vitest";
import { riskyReasons } from "../src/report.js";

describe("riskyReasons", () => {
  it("flags lowering a package you chose by 2 or more majors", () => {
    expect(riskyReasons([{ name: "react", from: "19.0.0", to: "16.14.0", direct: true }])).toHaveLength(1);
  });

  it("accepts a one-major downgrade", () => {
    expect(riskyReasons([{ name: "typescript", from: "5.4.5", to: "4.9.5", direct: true }])).toHaveLength(0);
  });

  it("ignores upgrades and packages you did not choose", () => {
    expect(
      riskyReasons([
        { name: "a", from: "1.0.0", to: "5.0.0", direct: true },
        { name: "b", from: "9.0.0", to: "2.0.0", direct: false },
      ]),
    ).toHaveLength(0);
  });
});
