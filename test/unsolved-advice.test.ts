import { describe, it, expect } from "vitest";
import { unsolvedAdvice } from "../src/report.js";

describe("unsolvedAdvice", () => {
  it("names the package that has the requirement and the version you use", () => {
    const text = unsolvedAdvice({
      code: "ERESOLVE",
      needer: { name: "enzyme-adapter-react-16", version: "1.15.8" },
      needed: { name: "react", spec: "^16.0.0-0", type: "peer" },
      current: { name: "react", version: "19.0.0" },
      fields: [],
    }).join("\n");
    expect(text).toContain("enzyme-adapter-react-16");
    expect(text).toContain("react 19.0.0");
    expect(text).toContain("3 package changes");
  });

  it("says nothing when the conflict details are missing", () => {
    expect(unsolvedAdvice({ code: "ERESOLVE", fields: [] })).toEqual([]);
  });
});
