import { describe, it, expect } from "vitest";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { detectManifest } from "../src/detect.js";

// Guards the one code path where npm's libraries unpack an archive (the `tar` library).
// Forcing tar 8 under pacote 22.0.2 crashed exactly here in the 2026-12-24 audit (docs/AUDIT.md).
// Offline: the tarball is built locally and has no dependencies. Needs `npm` on the PATH.
describe("archive dependencies", () => {
  it("resolves a project that depends on a local tarball", { timeout: 120000 }, async () => {
    const dir = mkdtempSync(join(tmpdir(), "ff-archive-"));
    const pkg = join(dir, "tiny");
    mkdirSync(pkg);
    writeFileSync(
      join(pkg, "package.json"),
      JSON.stringify({ name: "tiny-local", version: "1.0.0", main: "index.js" }),
    );
    writeFileSync(join(pkg, "index.js"), "module.exports = 1\n");
    execFileSync("npm", ["pack", "--pack-destination", dir, "--silent"], { cwd: pkg, stdio: "ignore" });

    const result = await detectManifest({
      name: "archive-test",
      version: "1.0.0",
      dependencies: { "tiny-local": `file:${join(dir, "tiny-local-1.0.0.tgz")}` },
    }, { sources: "root" });
    expect(result).toEqual({ status: "ok" });
  });
});
