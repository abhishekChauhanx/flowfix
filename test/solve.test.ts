import { describe, it, expect } from "vitest";
import semver from "semver";
import { solveManifest, applyChanges } from "../src/solve.js";
import type { SolveDeps } from "../src/solve.js";
import type { DetectResult, Manifest } from "../src/types.js";
import type { VersionInfo } from "../src/registry.js";

const info = (version: string, peers: Record<string, string> = {}): VersionInfo => ({
  version,
  peerDependencies: peers,
  optionalPeers: [],
  deprecated: false,
});

// A tiny pretend npm: only direct dependencies, peers checked against direct dependencies.
function fakeWorld(registry: Record<string, VersionInfo[]>): SolveDeps {
  const resolve = (name: string, spec: string) =>
    semver.maxSatisfying((registry[name] ?? []).map((v) => v.version), spec);
  return {
    versions: async (name) => registry[name] ?? [],
    detect: async (m: Manifest): Promise<DetectResult> => {
      const direct: Record<string, string> = { ...m.dependencies, ...m.devDependencies };
      for (const [name, spec] of Object.entries(direct)) {
        const version = resolve(name, spec);
        const meta = (registry[name] ?? []).find((v) => v.version === version);
        for (const [peer, range] of Object.entries(meta?.peerDependencies ?? {})) {
          if (!(peer in direct)) continue;
          const peerVersion = resolve(peer, direct[peer]);
          if (!peerVersion || !semver.satisfies(peerVersion, range)) {
            return {
              status: "conflict",
              conflict: {
                code: "ERESOLVE",
                needer: { name, version: version ?? "" },
                needed: { name: peer, spec: range, type: "peer" },
                current: { name: peer, version: peerVersion ?? "" },
                fields: [],
              },
            };
          }
        }
      }
      return { status: "ok" };
    },
  };
}

describe("applyChanges", () => {
  it("edits the right section and leaves the original alone", () => {
    const original: Manifest = { devDependencies: { a: "1.0.0" } };
    const next = applyChanges(original, [
      { name: "a", from: "1.0.0", to: "2.0.0", direct: true },
      { name: "b", from: null, to: "3.1.0", direct: false },
    ]);
    expect(next.devDependencies.a).toBe("^2.0.0");
    expect(next.dependencies.b).toBe("^3.1.0");
    expect(original).toEqual({ devDependencies: { a: "1.0.0" } });
  });
});

describe("solveManifest", () => {
  it("reports no conflict when there is none", async () => {
    const world = fakeWorld({ x: [info("1.0.0")] });
    const r = await solveManifest({ dependencies: { x: "1.0.0" } }, world);
    expect(r.status).toBe("no-conflict");
  });

  it("upgrades the old plugin instead of downgrading the user's eslint (case 006)", async () => {
    const world = fakeWorld({
      eslint: [info("9.17.0"), info("8.57.1")],
      "eslint-plugin-react": [info("7.37.5", { eslint: "^8 || ^9" }), info("7.33.2", { eslint: "^8" })],
    });
    const r = await solveManifest(
      { devDependencies: { eslint: "9.17.0", "eslint-plugin-react": "7.33.2" } },
      world,
    );
    expect(r.status).toBe("solved");
    if (r.status !== "solved") return;
    expect(r.solutions[0].changes).toEqual([
      { name: "eslint-plugin-react", from: "7.33.2", to: "7.37.5", direct: true },
    ]);
    // the downgrade of eslint is still offered, but ranked behind
    expect(r.solutions.length).toBeGreaterThan(1);
  });

  it("finds a two-change fix by following the new conflict (case 014)", async () => {
    const world = fakeWorld({
      react: [info("19.0.0"), info("18.3.1")],
      redux: [info("5.0.1"), info("4.2.1")],
      "react-redux": [
        info("9.2.0", { react: "^18 || ^19", redux: "^5.0.0" }),
        info("7.2.9", { react: "^16.8.3 || ^17 || ^18" }),
      ],
    });
    const r = await solveManifest(
      { dependencies: { react: "19.0.0", "react-redux": "7.2.9", redux: "4.2.1" } },
      world,
    );
    expect(r.status).toBe("solved");
    if (r.status !== "solved") return;
    expect(r.solutions[0].changes.map((c) => c.name).sort()).toEqual(["react-redux", "redux"]);
  });

  it("says unsolved when nothing satisfies everyone (case 015 style)", async () => {
    const world = fakeWorld({
      react: [info("19.0.0")],
      "enzyme-adapter": [info("1.15.8", { react: "^16" })],
    });
    const r = await solveManifest(
      { dependencies: { react: "19.0.0", "enzyme-adapter": "1.15.8" } },
      world,
    );
    expect(r.status).toBe("unsolved");
  });

  it("passes a detector error straight through", async () => {
    const world = fakeWorld({});
    world.detect = async () => ({ status: "error", message: "boom" });
    expect(await solveManifest({}, world)).toEqual({ status: "error", message: "boom" });
  });
});

describe("alternatives", () => {
  it("offers different fixes, not patch variants of the same one", async () => {
    const world = fakeWorld({
      eslint: [info("9.17.0"), info("8.57.1")],
      "eslint-plugin-react": [
        info("7.37.5", { eslint: "^8 || ^9" }),
        info("7.37.4", { eslint: "^8 || ^9" }),
        info("7.37.3", { eslint: "^8 || ^9" }),
        info("7.33.2", { eslint: "^8" }),
      ],
    });
    const r = await solveManifest(
      { devDependencies: { eslint: "9.17.0", "eslint-plugin-react": "7.33.2" } },
      world,
    );
    expect(r.status).toBe("solved");
    if (r.status !== "solved") return;
    expect(r.solutions.length).toBe(2);
    expect(r.solutions[0].changes[0].to).toBe("7.37.5");
  });
});

describe("ancient versions and errors", () => {
  it("does not offer very old versions that never had the requirement", async () => {
    const world = fakeWorld({
      eslint: [info("9.17.0"), info("8.57.1")],
      "eslint-plugin-react": [
        info("7.37.5", { eslint: "^8 || ^9" }),
        info("7.33.2", { eslint: "^8" }),
        info("1.0.0"),
      ],
    });
    const r = await solveManifest(
      { devDependencies: { eslint: "9.17.0", "eslint-plugin-react": "7.33.2" } },
      world,
    );
    expect(r.status).toBe("solved");
    if (r.status !== "solved") return;
    expect(r.solutions.flatMap((s) => s.changes.map((c) => c.to))).not.toContain("1.0.0");
  });

  it("reports why nothing could be verified when npm errors out", async () => {
    let calls = 0;
    const base = fakeWorld({
      react: [info("19.0.0"), info("16.14.0")],
      adapter: [info("1.0.0", { react: "^16" })],
    });
    const deps: SolveDeps = {
      versions: base.versions,
      detect: async (m) =>
        calls++ === 0
          ? base.detect(m)
          : { status: "error", message: "No matching version found\nmore detail" },
    };
    const r = await solveManifest({ dependencies: { react: "19.0.0", adapter: "1.0.0" } }, deps);
    expect(r.status).toBe("unsolved");
    if (r.status === "unsolved") expect(r.errors).toEqual(["No matching version found"]);
  });
});

describe("deprecated-only fixes", () => {
  it("finds a fix that exists only in a deprecated version and flags it (case 005)", async () => {
    const dep = (version: string, peers: Record<string, string> = {}): VersionInfo => ({
      ...info(version, peers),
      deprecated: true,
    });
    const world = fakeWorld({
      eslint: [info("9.17.0"), dep("8.57.1")],
      "eslint-config-airbnb-base": [info("15.0.0", { eslint: "^7.32.0 || ^8.2.0" })],
    });
    const r = await solveManifest(
      { devDependencies: { eslint: "9.17.0", "eslint-config-airbnb-base": "15.0.0" } },
      world,
    );
    expect(r.status).toBe("solved");
    if (r.status !== "solved") return;
    expect(r.solutions[0].changes).toEqual([
      { name: "eslint", from: "9.17.0", to: "8.57.1", direct: true, deprecated: true },
    ]);
  });
});

describe("blocked sources", () => {
  it("returns blocked when the very first check is blocked", async () => {
    const world = fakeWorld({});
    world.detect = async () => ({ status: "blocked", code: "EALLOWGIT", package: "git-dep@x", message: "m" });
    expect(await solveManifest({}, world)).toEqual({
      status: "blocked",
      code: "EALLOWGIT",
      package: "git-dep@x",
      message: "m",
    });
  });

  it("skips an option that needs a blocked source and says so", async () => {
    let calls = 0;
    const base = fakeWorld({
      react: [info("19.0.0"), info("16.14.0")],
      adapter: [info("1.0.0", { react: "^16" })],
    });
    const deps: SolveDeps = {
      versions: base.versions,
      detect: async (m) =>
        calls++ === 0 ? base.detect(m) : { status: "blocked", code: "EALLOWREMOTE", message: "x" },
    };
    const r = await solveManifest({ dependencies: { react: "19.0.0", adapter: "1.0.0" } }, deps);
    expect(r.status).toBe("unsolved");
    if (r.status === "unsolved") expect(r.errors[0]).toContain("outside the npm registry");
  });
});

describe("search limits", () => {
  // Five newer adapter versions all fix the conflict, so there are plenty of alternatives to explore.
  const registry: Record<string, VersionInfo[]> = {
    target: [info("2.0.0")],
    adapter: [
      ...["6.0.0", "5.0.0", "4.0.0", "3.0.0", "2.0.0"].map((v) => info(v, { target: "^2" })),
      info("1.0.0", { target: "^1" }),
    ],
  };
  const manifest = { dependencies: { target: "2.0.0", adapter: "1.0.0" } };

  const counted = () => {
    const world = fakeWorld(registry);
    const calls = { n: 0 };
    const detect = world.detect;
    world.detect = async (m) => {
      calls.n++;
      return detect(m);
    };
    return { world, calls };
  };

  it("stops looking for alternatives a few checks after the first verified fix", async () => {
    const { world, calls } = counted();
    const r = await solveManifest(manifest, world, { maxSolutions: 10, maxExtraChecks: 1 });
    expect(r.status).toBe("solved");
    if (r.status === "solved") expect(r.solutions).toHaveLength(2);
    expect(calls.n).toBe(3); // the first check, the first fix, one alternative
  });

  it("can stop right after the first fix", async () => {
    const { world, calls } = counted();
    const r = await solveManifest(manifest, world, { maxSolutions: 10, maxExtraChecks: 0 });
    expect(r.status).toBe("solved");
    if (r.status === "solved") expect(r.solutions).toHaveLength(1);
    expect(calls.n).toBe(2);
  });

  it("still offers several fixes by default (the first plus three more checks)", async () => {
    const { world } = counted();
    const r = await solveManifest(manifest, world, { maxSolutions: 10 });
    expect(r.status).toBe("solved");
    if (r.status === "solved") expect(r.solutions).toHaveLength(4);
  });

  it("stops at the time limit and says so", async () => {
    let clock = 0;
    const world: SolveDeps = {
      versions: async (name) => registry[name] ?? [],
      detect: async () => {
        clock += 60;
        return {
          status: "conflict",
          conflict: {
            code: "ERESOLVE",
            needer: { name: "adapter", version: "1.0.0" },
            needed: { name: "target", spec: "^1", type: "peer" },
            current: { name: "target", version: "2.0.0" },
            fields: [],
          },
        };
      },
    };
    const r = await solveManifest(manifest, world, { timeLimitMs: 100, now: () => clock });
    expect(r.status).toBe("unsolved");
    if (r.status === "unsolved") {
      expect(r.timedOut).toBe(true);
      expect(r.detections).toBe(2);
    }
  });
});

describe("risky alternatives", () => {
  const manifest = { devDependencies: { ts: "5.4.5", tool: "1.0.0" } };

  const run = async (registry: Record<string, VersionInfo[]>) => {
    const world = fakeWorld(registry);
    const detect = world.detect;
    const calls = { n: 0 };
    world.detect = async (m) => {
      calls.n++;
      return detect(m);
    };
    const r = await solveManifest(manifest, world, { maxSolutions: 10, maxExtraChecks: 10 });
    return { r, calls };
  };

  it("does not spend a check verifying a risky option once a safe fix exists", async () => {
    const { r, calls } = await run({
      ts: [info("5.4.5"), info("4.9.5"), info("3.9.10")],
      tool: [info("1.0.0", { ts: "^3 || ^4" })],
    });
    expect(r.status).toBe("solved");
    if (r.status === "solved") expect(r.solutions.map((s) => s.changes[0].to)).toEqual(["4.9.5"]);
    expect(calls.n).toBe(2); // the first check and the safe fix; the 5 -> 3 downgrade is skipped
  });

  it("still verifies a risky option when it is the only way", async () => {
    const { r, calls } = await run({
      ts: [info("5.4.5"), info("3.9.10")],
      tool: [info("1.0.0", { ts: "^3" })],
    });
    expect(r.status).toBe("solved");
    if (r.status === "solved") expect(r.solutions.map((s) => s.changes[0].to)).toEqual(["3.9.10"]);
    expect(calls.n).toBe(2);
  });
});
