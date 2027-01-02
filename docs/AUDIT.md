# Dependency audit, 2026-12-24

FlowFix 0.0.1, Node 24.22.2, Linux. Parent packages checked at their latest releases:
pacote 22.0.2 (depends on tar ^7.4.3) and @npmcli/arborist 10.0.5 (minimatch ^10.0.3).

## Advisories
`npm audit --omit=dev`: 3 findings (2 moderate, 1 high). tar (flagged 8.0.1 and older, installed
7.5.24 under pacote) and minimatch (flagged 7.0.0 to 11.0.7, installed 10.2.6 under Arborist).
`npm audit fix --force` proposes Arborist 6.2.5, a large downgrade. Not acceptable.

## Runtime trace (scripts/trace-modules.cjs)
It counts calls into `tar` and `minimatch` while FlowFix runs.

| Scenario | tar | minimatch |
|---|---|---|
| Registry-only projects: cases 001, 002, 005, 006, 014, 015, and 001 with --before | loaded, 0 calls | loaded, 0 calls |
| Project with a tarball-URL dependency | `tar.x` called 2 times | 0 calls |
| Project with a local-tarball dependency | `tar.x` called 2 times | not measured |
| Project with `workspaces` globs in package.json | not called | 0 calls |

A positive control (`minimatch('a/b','a/*')`) was counted, so the tracer does see minimatch calls.
Limits: the tracer does not count archive creation (`tar.c`); git and file-directory sources were
not traced; the workspace folders did not exist in the test project.

## Override experiment (throwaway copy, tar 8.2.1)
`overrides: { tar: ^8.1.12, minimatch: ^11.0.22 }`:
- audit: 0 vulnerabilities; typecheck, 58 offline tests, 38 network tests: all pass.
- project with a tarball dependency: crash in the traced run, `TypeError: extract needs input
  or file` (pacote/lib/fetcher.js:389). A second run without the tracer also crashed: about 75 KB
  of raw output and exit code 1. tar 8 expects an `input` or `file` option; pacote 22.0.2 calls it
  the tar 7 way.
- Lesson: the existing tests use only registry packages, so they could not catch this.
  `test/archive-path.test.ts` now covers the archive path offline.

## Consumer install
`npm install` of the packed tarball in a clean folder resolves tar 7.5.24 and minimatch 10.2.6:
the overrides do not apply to consumers. A shrinkwrap test was attempted but invalid (the
`npm shrinkwrap` command printed npm's help text), and is moot because tar 8 breaks pacote.

## Decision
No overrides, no shrinkwrap. Document the exposure (SECURITY.md); refuse non-registry direct
dependencies by default (planned: feature/non-registry-guard); Dependabot for upstream updates,
with test/archive-path.test.ts as the acceptance check for any pacote or tar change.

## Open gaps
- Transitive git/URL dependencies inside registry packages can still trigger extraction.
- Archive creation, git and file-directory sources are not traced.
- A relative `file:` path in package.json cannot be analysed: FlowFix works in a temporary
  copy of the folder, so the path no longer points at the file.

## Reproduce

    NODE_OPTIONS="--require $PWD/scripts/trace-modules.cjs" node dist/cli.js fix --path <project>


## Fetch-source restrictions (2026-12-26)
Arborist accepts `allowGit`, `allowRemote`, `allowFile`, `allowDirectory` (`none`, `root` or `all`)
and pacote enforces them (`pacote/lib/fetcher.js`, errors `EALLOWGIT` and so on).

| Project | all | none | root |
|---|---|---|---|
| git dependency in the project's own package.json | ok | blocked | ok |
| local tarball in the project's own package.json | ok | ok | ok |
| tarball whose package depends on a git repository | ok | blocked | blocked (non-root) |
| tarball whose package depends on a URL | ok | not run | blocked (non-root) |
| case 002 (has a lockfile) | ERESOLVE | ERESOLVE | not run |
| clean registry project with a lockfile | ok | ok | ok |
| case 006 (registry only) | not run | ERESOLVE | not run |

Decision: FlowFix passes `none` by default and `root` with `--allow-non-registry`.
Tests: `test/restrict-sources.test.ts` (offline, local tarballs, a local git repository and a
localhost web server).
Git `prepare` experiment: resolving a git dependency, with or without FlowFix, did not run its
`prepare` script; a full `npm install` did (so the marker works). One local-repository test only.
Note: the npm CLI's own defaults (`allow-git=none`, `allow-remote=none`) do not apply to FlowFix,
because it uses npm's libraries directly; FlowFix sets the options itself.

## Dependabot's own explanation (security job log, 2026-12-28)
The latest tar version Dependabot could install was 7.5.24, because pacote 22.0.2 requires
tar ^7.4.3 and @npmcli/arborist 10.0.5 requires it through pacote. It said tar cannot be updated
automatically, the earliest fixed version is 8.0.2, and the options are a pacote/arborist release
that depends on a fixed tar, or an override. The override breaks archive handling (see above), so
no tar pull request is expected until npm's own libraries move to tar 8.

## Advisories published after the first audit
2026-12-31: two more alerts on the same packages, tar (medium, "quadratic splitPrefix() on header
re-encode") and minimatch (medium, "superlinear compile-time CPU DoS in mergeRows"). The repository
then showed 26 open alerts on package-lock.json (21 high, 5 moderate). Same parents and same
constraint: pacote and arborist still pin tar ^7.4.3 and minimatch ^10.0.3, and no release with a
fixed range exists. These two were not assessed in detail: the trace covers extraction and glob
matching, not archive creation (tar.c). Re-check when a pacote or arborist release changes its
tar or minimatch range, and run the archive-path test first.
