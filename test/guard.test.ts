import { describe, it, expect } from "vitest";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { checkManifest, mustRefuse, refusalLines, type Finding } from "../src/guard.js";
import { solveProject } from "../src/solve.js";

const kindOf = (spec: string) => checkManifest({ dependencies: { pkg: spec } }).findings[0]?.kind;
const finding = (kind: Finding["kind"]): Finding => ({ name: "x", spec: "s", where: "dependencies", kind });

describe("registry specs are accepted", () => {
  it.each(["^1.0.0", "~2.3.4", "1.2.3", "latest", "*", "", "1.x", "npm:left-pad@^1"])("accepts %j", (spec) => {
    expect(kindOf(spec)).toBeUndefined();
  });
});

describe("non-registry specs are classified (npm-package-arg 14)", () => {
  it.each([
    ["git+https://github.com/a/b.git", "git"],
    ["github:a/b", "git"],
    ["a/b", "git"],
    ["https://example.com/x.tgz", "remote"],
    ["http://example.com/x.tgz", "remote"],
    ["file:./x.tgz", "file"],
    ["file:/abs/x.tgz", "file"],
    ["file:../x", "directory"],
    ["../x", "directory"],
    ["link:../x", "unsupported"],
    ["workspace:*", "unsupported"],
  ])("classifies %j as %s", (spec, kind) => {
    expect(kindOf(spec)).toBe(kind);
  });
});

describe("checkManifest", () => {
  it("looks in every dependency section", () => {
    const { findings } = checkManifest({
      dependencies: { a: "github:x/a" },
      devDependencies: { b: "https://example.com/b.tgz" },
      optionalDependencies: { c: "file:/abs/c.tgz" },
      peerDependencies: { d: "../d" },
    });
    expect(findings.map((f) => `${f.where}:${f.name}:${f.kind}`)).toEqual([
      "dependencies:a:git",
      "devDependencies:b:remote",
      "optionalDependencies:c:file",
      "peerDependencies:d:directory",
    ]);
  });

  it("looks inside overrides, including nested ones, and skips $references", () => {
    const { findings } = checkManifest({
      overrides: {
        foo: "git+https://github.com/a/b.git",
        bar: { ".": "1.0.0", baz: "https://example.com/x.tgz" },
        qux: "$react",
      },
    });
    expect(findings.map((f) => `${f.name}:${f.kind}`)).toEqual(["foo:git", "bar > baz:remote"]);
    expect(findings.every((f) => f.where === "overrides")).toBe(true);
  });

  it("treats a non-string spec as unsupported", () => {
    const { findings } = checkManifest({ dependencies: { a: 5 as unknown as string } });
    expect(findings[0].kind).toBe("unsupported");
  });

  it("warns about workspaces and only about workspaces", () => {
    expect(checkManifest({ workspaces: ["packages/*"] }).warnings[0]).toContain("workspaces");
    expect(checkManifest({}).warnings).toEqual([]);
  });
});

describe("mustRefuse", () => {
  it("lets --allow-non-registry lift everything except unsupported specs", () => {
    const all = [finding("git"), finding("remote"), finding("file"), finding("directory"), finding("unsupported")];
    expect(mustRefuse(all, false)).toHaveLength(5);
    expect(mustRefuse(all, true).map((f) => f.kind)).toEqual(["unsupported"]);
  });
});

describe("refusalLines", () => {
  it("names the dependency and suggests the flag when it can help", () => {
    const text = refusalLines([{ name: "a", spec: "github:x/a", where: "dependencies", kind: "git" }]).join("\n");
    expect(text).toContain("a (dependencies): github:x/a [git repository]");
    expect(text).toContain("--allow-non-registry");
  });

  it("does not suggest the flag when npm cannot read the spec at all", () => {
    const text = refusalLines([{ name: "a", spec: "workspace:*", where: "dependencies", kind: "unsupported" }]).join("\n");
    expect(text).not.toContain("--allow-non-registry");
    expect(text).toContain("pnpm or yarn");
  });

  it("cleans control characters and cuts very long text", () => {
    const lines = refusalLines([
      { name: "evil\u001b[2J", spec: "x".repeat(300), where: "dependencies", kind: "git" },
    ]);
    const text = lines.join("\n");
    expect(text).not.toContain("\u001b");
    expect(text).toContain("evil?[2J");
    expect(text).toContain("...");
    expect(lines.every((l) => l.length < 400)).toBe(true);
  });
});

describe("solveProject guard (offline)", () => {
  const project = (manifest: object) => {
    const dir = mkdtempSync(join(tmpdir(), "ff-guard-"));
    writeFileSync(join(dir, "package.json"), JSON.stringify(manifest));
    return dir;
  };

  it("refuses a project with a git dependency before touching npm or the network", async () => {
    const r = await solveProject(
      project({ name: "t", version: "1.0.0", dependencies: { a: "git+https://github.com/a/b.git" } }),
    );
    expect(r.status).toBe("refused");
    if (r.status === "refused") expect(r.findings[0]).toMatchObject({ name: "a", kind: "git" });
  });

  it("passes the workspaces warning along with a refusal", async () => {
    const r = await solveProject(
      project({ name: "t", version: "1.0.0", workspaces: ["packages/*"], dependencies: { a: "https://example.com/a.tgz" } }),
    );
    expect(r.status).toBe("refused");
    expect(r.warnings?.[0]).toContain("workspaces");
  });

  it("still reports a missing package.json as an error", async () => {
    const r = await solveProject(mkdtempSync(join(tmpdir(), "ff-guard-none-")));
    expect(r.status).toBe("error");
  });
});

describe("relative path hint", () => {
  const f = (spec: string, kind: Finding["kind"]): Finding => ({ name: "x", spec, where: "dependencies", kind });

  it("is shown for relative paths", () => {
    expect(refusalLines([f("file:../x", "directory")]).join("\n")).toContain("temporary copy");
    expect(refusalLines([f("file:./x.tgz", "file")]).join("\n")).toContain("temporary copy");
  });

  it("is not shown for absolute paths", () => {
    expect(refusalLines([f("file:/abs/x.tgz", "file")]).join("\n")).not.toContain("temporary copy");
    expect(refusalLines([f("/abs/x", "directory")]).join("\n")).not.toContain("temporary copy");
  });
});

import { blockedLines } from "../src/guard.js";

describe("blockedLines", () => {
  it("names the kind of source and the package", () => {
    const text = blockedLines({ code: "EALLOWGIT", package: "git-dep@git+file:///x" }).join("\n");
    expect(text).toContain("a git repository");
    expect(text).toContain("git-dep@git+file:///x");
    expect(text).toContain("--allow-non-registry");
  });

  it("copes with an unknown code and no package", () => {
    const text = blockedLines({ code: "EALLOWSOMETHING" }).join("\n");
    expect(text).toContain("a source outside the npm registry");
    expect(text).not.toContain("undefined");
  });

  it("cleans control characters from the package text", () => {
    const text = blockedLines({ code: "EALLOWREMOTE", package: "evil\u001b[2J" }).join("\n");
    expect(text).not.toContain("\u001b");
  });
});
