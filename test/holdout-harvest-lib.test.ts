import { describe, it, expect } from "vitest";
import {
  extractManifest,
  sanitizeManifest,
  hasNonRegistrySpec,
  conflictKey,
  slugFor,
  selectCandidates,
  type Issue,
} from "../scripts/holdout-harvest-lib.mjs";

const F = "`".repeat(3);
const withManifest = (deps: Record<string, string>) =>
  `ERESOLVE\n${F}json\n${JSON.stringify({
    name: "x",
    author: "Someone <a@b.c>",
    scripts: { t: "x" },
    dependencies: deps,
  })}\n${F}\n`;
const withLog = (peer: string, from: string) =>
  [
    "npm error code ERESOLVE",
    "npm error While resolving: app@1.0.0",
    'npm error   react@"^19.0.0" from the root project',
    'npm error   lib@"^1.0.0" from the root project',
    "npm error Could not resolve dependency:",
    `npm error peer ${peer}@"^18" from ${from}@2.0.0`,
  ].join("\n");
const issue = (number: number, createdAt: string, repo: string, body: string): Issue => ({
  number,
  url: `https://github.com/${repo}/issues/${number}`,
  createdAt,
  repository: { nameWithOwner: repo },
  body,
});

describe("extractManifest", () => {
  it("returns a fenced package.json with at least two dependencies", () => {
    const m = extractManifest(withManifest({ react: "^19", lib: "^1" }));
    expect(m && (m as { dependencies: unknown }).dependencies).toEqual({ react: "^19", lib: "^1" });
  });

  it("ignores blocks with one dependency, invalid JSON, or no fences", () => {
    expect(extractManifest(withManifest({ react: "^19" }))).toBeNull();
    expect(extractManifest(`${F}json\n{ not json\n${F}`)).toBeNull();
    expect(extractManifest("no code here")).toBeNull();
    expect(extractManifest(undefined as unknown as string)).toBeNull();
  });
});

describe("sanitizeManifest and hasNonRegistrySpec", () => {
  it("keeps only what npm needs", () => {
    const clean = sanitizeManifest({
      name: "secret-app",
      author: "Someone <a@b.c>",
      scripts: { x: "y" },
      dependencies: { a: "^1" },
      overrides: { b: "2.0.0" },
      peerDependencies: { c: "^3" },
    });
    expect(clean).toEqual({
      name: "case",
      version: "1.0.0",
      dependencies: { a: "^1" },
      peerDependencies: { c: "^3" },
      overrides: { b: "2.0.0" },
    });
  });

  it.each(["file:../x", "https://x.test/a.tgz", "github:a/b", "user/repo", "../x", "/abs/x", "git+ssh://git@h/a.git"])(
    "flags %s as not from the registry",
    (spec) => {
      expect(hasNonRegistrySpec({ dependencies: { a: spec } })).toBe(true);
    },
  );

  it.each(["^1.0.0", "~2.3.4", "1.2.3", "latest", "*", "1.x", "npm:left-pad@^1", ">=1 <2"])(
    "accepts %s",
    (spec) => {
      expect(hasNonRegistrySpec({ dependencies: { a: spec } })).toBe(false);
    },
  );

  it("treats a non-string spec as not from the registry", () => {
    expect(hasNonRegistrySpec({ dependencies: { a: 5 } })).toBe(true);
  });
});

describe("conflictKey and slugFor", () => {
  it("names the first unmet peer requirement", () => {
    expect(conflictKey(withLog("react", "lib-a"))).toBe("react<-lib-a");
    expect(conflictKey('Could not resolve dependency:\npeer @scope/x@"^1" from @other/y@3.0.0')).toBe("@scope/x<-@other/y");
    expect(conflictKey("nothing here")).toBeNull();
  });

  it("makes a safe slug", () => {
    expect(slugFor({ number: 12, url: "u", createdAt: "d", repository: { nameWithOwner: "Foo/Bar.js" } })).toBe("foo-bar-js-12");
    expect(slugFor({ number: 7, url: "u", createdAt: "d" })).toBe("repo-7");
    expect(slugFor({ number: 1, url: "u", createdAt: "d", repository: { nameWithOwner: "a/" + "b".repeat(100) } }).length).toBeLessThanOrEqual(60);
  });
});

describe("selectCandidates", () => {
  it("takes the newest first and stops at the limit", () => {
    const issues = [
      issue(1, "2026-01-01T00:00:00Z", "a/a", withLog("p1", "f1")),
      issue(2, "2026-03-01T00:00:00Z", "b/b", withLog("p2", "f2")),
      issue(3, "2026-02-01T00:00:00Z", "c/c", withLog("p3", "f3")),
    ];
    expect(selectCandidates(issues, { limit: 2 }).chosen.map((c) => c.issue.number)).toEqual([2, 3]);
  });

  it("prefers the reporter's package.json and strips personal fields", () => {
    const { chosen } = selectCandidates([issue(1, "2026-01-01T00:00:00Z", "a/a", withManifest({ react: "^19", lib: "^1" }))]);
    expect(chosen[0].origin).toBe("package.json");
    expect(chosen[0].manifest).toEqual({ name: "case", version: "1.0.0", dependencies: { react: "^19", lib: "^1" } });
  });

  it("rebuilds from the log when there is no package.json", () => {
    const { chosen } = selectCandidates([issue(1, "2026-01-01T00:00:00Z", "a/a", withLog("react", "x"))]);
    expect(chosen[0].origin).toBe("log");
    expect(chosen[0].manifest).toEqual({
      name: "case",
      version: "1.0.0",
      dependencies: { react: "^19.0.0", lib: "^1.0.0" },
    });
  });

  it("skips own repositories, known cases and unsuitable reports, and counts why", () => {
    const oneDep = ["npm error code ERESOLVE", 'npm error   react@"^19.0.0" from the root project'].join("\n");
    const { chosen, skipped } = selectCandidates(
      [
        issue(1, "2026-01-08T00:00:00Z", "me/x", withLog("p1", "f1")),
        issue(2, "2026-01-07T00:00:00Z", "a/a", withLog("p2", "f2")),
        issue(3, "2026-01-06T00:00:00Z", "b/b", "just words"),
        issue(4, "2026-01-05T00:00:00Z", "c/c", oneDep),
        issue(5, "2026-01-04T00:00:00Z", "d/d", withManifest({ react: "^19", lib: "github:a/b" })),
        issue(6, "2026-01-03T00:00:00Z", "e/e", withLog("p6", "f6")),
      ],
      { excludeOwner: "me", existing: new Set(["https://github.com/a/a/issues/2"]) },
    );
    expect(chosen.map((c) => c.issue.number)).toEqual([6]);
    expect(skipped).toMatchObject({ own: 1, existing: 1, noError: 1, fewDeps: 1, nonRegistry: 1 });
  });

  it("takes at most 2 cases per conflicting pair and 3 per repository", () => {
    const samePair = [
      issue(1, "2026-01-01T00:00:00Z", "a/a", withLog("react", "lib-a")),
      issue(2, "2026-01-02T00:00:00Z", "b/b", withLog("react", "lib-a")),
      issue(3, "2026-01-03T00:00:00Z", "c/c", withLog("react", "lib-a")),
    ];
    const r1 = selectCandidates(samePair);
    expect(r1.chosen.map((c) => c.issue.number)).toEqual([3, 2]);
    expect(r1.skipped.sameCause).toBe(1);

    const oneRepo = [1, 2, 3, 4].map((n) => issue(n, `2026-01-0${n}T00:00:00Z`, "a/a", withLog(`p${n}`, `f${n}`)));
    const r2 = selectCandidates(oneRepo);
    expect(r2.chosen).toHaveLength(3);
    expect(r2.skipped.repoLimit).toBe(1);
  });
});
