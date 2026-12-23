import { describe, it, expect } from "vitest";
import { VERSION } from "../src/index.js";

describe("smoke", () => {
  it("has a version number", () => {
    expect(VERSION).toMatch(/^\d+\.\d+\.\d+$/);
  });
});
