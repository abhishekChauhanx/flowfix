import { describe, it, expect } from "vitest";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

function run(cmd: string, args: string[]): string {
  try {
    return execFileSync(cmd, args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
  } catch (e) {
    const err = e as { message?: string; stderr?: string | Buffer };
    throw new Error(`${cmd} ${args.join(" ")} failed: ${String(err.stderr || err.message).slice(0, 600)}`);
  }
}

type PackInfo = { files: { path: string }[]; size?: number };

// `npm pack --json` prints an array in older npm and an object keyed by package name in npm 12.
// Text printed around the JSON is skipped.
export function firstPack(text: string): PackInfo {
  const start = text.search(/[[{]/);
  if (start < 0) throw new Error("no JSON in npm output: " + text.slice(0, 300));
  const parsed: unknown = JSON.parse(text.slice(start));
  const candidate = Array.isArray(parsed)
    ? parsed[0]
    : parsed && typeof parsed === "object" && "files" in parsed
      ? parsed
      : Object.values((parsed ?? {}) as Record<string, unknown>)[0];
  if (!candidate || !Array.isArray((candidate as PackInfo).files)) {
    throw new Error("npm pack --json has no file list: " + text.slice(start, start + 300));
  }
  return candidate as PackInfo;
}

describe("firstPack", () => {
  const info = { files: [{ path: "a" }], size: 7 };

  it("reads the array shape and the object-keyed shape", () => {
    expect(firstPack(JSON.stringify([info]))).toEqual(info);
    expect(firstPack(JSON.stringify({ flowfix: info }))).toEqual(info);
    expect(firstPack("npm notice hello\n" + JSON.stringify([info]))).toEqual(info);
  });

  it("explains itself when there is no file list", () => {
    expect(() => firstPack("not json")).toThrow(/no JSON/);
    expect(() => firstPack(JSON.stringify({ flowfix: { size: 1 } }))).toThrow(/no file list/);
  });
});

describe("the package that would be published", () => {
  it("contains only the built code, the readme and the licence", { timeout: 120000 }, () => {
    run("npm", ["run", "build"]);
    const pack = firstPack(run("npm", ["pack", "--dry-run", "--json", "--ignore-scripts"]));
    const files = pack.files.map((f) => f.path);
    const allowed = (p: string) =>
      p.startsWith("dist/") || ["package.json", "README.md", "LICENSE"].includes(p);
    const unexpected = files.filter((p) => !allowed(p));
    expect(unexpected, `unexpected files in the package: ${unexpected.join(", ")}`).toEqual([]);
    for (const needed of ["dist/cli.js", "dist/index.js", "README.md", "LICENSE", "package.json"]) {
      expect(files, `missing from the package: ${needed}`).toContain(needed);
    }
    expect(pack.size ?? 0, "package size in bytes").toBeLessThan(150_000);
  });

  it("starts with a node shebang and reports the version in package.json", () => {
    expect(readFileSync("dist/cli.js", "utf8").startsWith("#!/usr/bin/env node")).toBe(true);
    const version = JSON.parse(readFileSync("package.json", "utf8")).version;
    expect(run("node", ["dist/cli.js", "--version"]).trim()).toBe(version);
  });
});
