import { describe, it, expect, beforeAll } from "vitest";
import { mkdtempSync, mkdirSync, writeFileSync, createReadStream } from "node:fs";
import { createServer } from "node:http";
import { execFileSync } from "node:child_process";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { detectManifest } from "../src/detect.js";

// Needs `npm` and `git` on the PATH. Everything else is built locally: no internet.
function makePackage(root: string, manifest: Record<string, unknown>): string {
  const src = mkdtempSync(join(root, "src-"));
  writeFileSync(join(src, "package.json"), JSON.stringify(manifest));
  writeFileSync(join(src, "index.js"), "module.exports = 1\n");
  return src;
}

function pack(root: string, manifest: { name: string; version: string } & Record<string, unknown>): string {
  const src = makePackage(root, manifest);
  execFileSync("npm", ["pack", "--pack-destination", root, "--silent"], { cwd: src, stdio: "ignore" });
  return join(root, `${manifest.name}-${manifest.version}.tgz`);
}

function gitRepo(root: string): string {
  const dir = makePackage(root, { name: "git-dep", version: "1.0.0" });
  const git = (...args: string[]) =>
    execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t.invalid", ...args], { cwd: dir, stdio: "ignore" });
  git("init", "-q");
  git("add", "-A");
  git("commit", "-q", "-m", "init");
  return dir;
}

const project = (deps: Record<string, string>) => ({ name: "p", version: "1.0.0", dependencies: deps });

describe("fetch source restrictions", () => {
  let root = "";
  let leaf = "";
  let withGit = "";

  beforeAll(() => {
    root = mkdtempSync(join(tmpdir(), "ff-restrict-"));
    mkdirSync(root, { recursive: true });
    leaf = pack(root, { name: "leaf", version: "1.0.0" });
    const gitDir = gitRepo(root);
    withGit = pack(root, {
      name: "with-git",
      version: "1.0.0",
      dependencies: { "git-dep": `git+file://${gitDir}` },
    });
  }, 120000);

  it("blocks a local tarball named in the project itself by default", { timeout: 120000 }, async () => {
    const r = await detectManifest(project({ leaf: `file:${leaf}` }));
    expect(r).toMatchObject({ status: "blocked", code: "EALLOWFILE" });
  });

  it("allows that tarball when the project's own sources are allowed", { timeout: 120000 }, async () => {
    expect(await detectManifest(project({ leaf: `file:${leaf}` }), { sources: "root" })).toEqual({ status: "ok" });
  });

  it("blocks a git dependency hidden inside a tarball, even when the project's own sources are allowed", { timeout: 120000 }, async () => {
    const r = await detectManifest(project({ "with-git": `file:${withGit}` }), { sources: "root" });
    expect(r.status).toBe("blocked");
    if (r.status === "blocked") {
      expect(r.code).toBe("EALLOWGIT");
      expect(r.package).toContain("git-dep");
    }
  });

  it("allows the same project when everything is allowed (proves the test itself is sound)", { timeout: 120000 }, async () => {
    expect(await detectManifest(project({ "with-git": `file:${withGit}` }), { sources: "all" })).toEqual({ status: "ok" });
  });

  it("blocks a URL dependency hidden inside a tarball, and allows it with everything allowed", { timeout: 120000 }, async () => {
    const server = createServer((_req, res) => {
      res.writeHead(200, { "content-type": "application/octet-stream" });
      createReadStream(leaf).pipe(res);
    });
    await new Promise<void>((ok) => server.listen(0, "127.0.0.1", ok));
    try {
      const port = (server.address() as AddressInfo).port;
      const withUrl = pack(root, {
        name: "with-url",
        version: "1.0.0",
        dependencies: { leaf: `http://127.0.0.1:${port}/leaf.tgz` },
      });
      const blocked = await detectManifest(project({ "with-url": `file:${withUrl}` }), { sources: "root" });
      expect(blocked).toMatchObject({ status: "blocked", code: "EALLOWREMOTE" });
      const allowed = await detectManifest(project({ "with-url": `file:${withUrl}` }), { sources: "all" });
      expect(allowed).toEqual({ status: "ok" });
    } finally {
      server.close();
    }
  });
});
