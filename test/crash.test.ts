import { describe, it, expect } from "vitest";
import { describeCrash, installCrashHandlers } from "../src/crash.js";

describe("describeCrash", () => {
  it("shows one short line and a hint", () => {
    const text = describeCrash(new TypeError("extract needs input or file\n    at a (/very/long/path)"), false);
    expect(text).toBe(
      "flowfix: unexpected error: extract needs input or file\nRun again with FLOWFIX_DEBUG=1 for technical details.\n",
    );
  });

  it("cuts very long messages", () => {
    const text = describeCrash(new Error("x".repeat(5000)), false);
    expect(text.length).toBeLessThan(500);
    expect(text).toContain("...");
  });

  it("includes the stack only in debug mode", () => {
    const err = new Error("boom");
    expect(describeCrash(err, true)).toContain("    at ");
    expect(describeCrash(err, false)).not.toContain("    at ");
  });

  it("copes with values that are not errors", () => {
    expect(describeCrash("plain text", false)).toContain("plain text");
    expect(describeCrash(undefined, false)).toContain("undefined");
  });

  it("never prints an empty message", () => {
    expect(describeCrash(new Error(""), false)).toContain("unknown error");
  });
});

describe("installCrashHandlers", () => {
  const setup = () => {
    const handlers: Record<string, (e: unknown) => void> = {};
    const writes: string[] = [];
    const exits: number[] = [];
    installCrashHandlers({
      on: (event, h) => {
        handlers[event] = h;
      },
      exit: (c) => {
        exits.push(c);
      },
      write: (t) => {
        writes.push(t);
      },
      debug: false,
    });
    return { handlers, writes, exits };
  };

  it("registers both kinds of handler", () => {
    const { handlers } = setup();
    expect(Object.keys(handlers).sort()).toEqual(["uncaughtException", "unhandledRejection"]);
  });

  it("prints once, exits with 3, and ignores a second error", () => {
    const { handlers, writes, exits } = setup();
    handlers.uncaughtException(new Error("first"));
    handlers.unhandledRejection(new Error("second"));
    expect(exits).toEqual([3]);
    expect(writes).toHaveLength(1);
    expect(writes[0]).toContain("first");
  });
});
