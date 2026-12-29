# Security policy

## Reporting a vulnerability
Please do not open a public issue. Use GitHub's private reporting: open the repository's
Security tab and choose "Report a vulnerability".

## What FlowFix does with your project
- Reads `package.json` (and `package-lock.json` if present) from the folder you point it at.
- Copies them into a temporary folder and asks npm's own resolver (`@npmcli/arborist`) to build
  a dependency tree there, with install scripts switched off. Nothing is installed.
- Contacts the public npm registry to read package metadata. Private registries and `.npmrc`
  settings are not supported yet.
- Changes your project only when you pass `--apply`, and then only `package.json`.
- Sends no telemetry.

## Sources outside the npm registry (git, URL, file, folder)
- By default FlowFix refuses a project whose own `package.json` names such a dependency (in
  dependencies, devDependencies, optionalDependencies, peerDependencies or overrides), and it
  tells npm's resolver not to fetch any such source at all.
- With `--allow-non-registry`, only sources written in your own `package.json` are allowed. The
  same kinds of source inside one of your dependencies are blocked and FlowFix stops with exit code 2.
- Measured on 2026-12-26 with @npmcli/arborist 10.0.5, pacote 22.0.2 and npm-package-arg 14.0.0:
  git and URL sources hidden inside a tarball were blocked while the project's own were allowed
  (details in `docs/AUDIT.md`).
- Resolving a git dependency did not run its `prepare` script in our test (a local git repository,
  scripts allowed). A full `npm install` did run it. This was one test, so it is not a guarantee.
- Not covered: git submodules, other git hosts, and behaviour of future npm releases.

## Known advisories in dependencies (measured 2026-12-24, FlowFix 0.0.1)
`npm audit --omit=dev` reports 3 advisories in libraries that npm's own packages pin:

| Library | Pulled in by | Flagged versions | What we measured |
|---|---|---|---|
| tar 7.5.24 | pacote 22.0.2 (requires tar ^7.4.3) | 8.0.1 and older (all 7.x) | Never called for projects whose dependencies all come from the npm registry. Called (twice) when the project depends on a tarball, whether a URL or a local file. With the restrictions above, that happens only if you pass `--allow-non-registry`. |
| minimatch 10.2.6 | @npmcli/arborist 10.0.5 (requires ^10.0.3) | 7.0.0 to 11.0.7 | Never called in any scenario we traced, including a project with `workspaces`. |

Both parents were at their latest release when we checked, so there is no upstream version to
upgrade to. Forcing `tar` 8 with an npm override makes pacote 22.0.2 crash when it unpacks an
archive, and npm ignores `overrides` for people who install FlowFix anyway. Details and
reproduction steps are in `docs/AUDIT.md`.

## Using FlowFix safely
- Run FlowFix only on projects you trust, and use `--allow-non-registry` only when you trust the
  sources named in your own `package.json`.
- For code you do not trust, run FlowFix inside a throwaway container or virtual machine.
- Dependencies are watched by Dependabot, and we update when upstream releases a fix.

## Code scanning and dependency review
Pull requests are also checked by CodeQL (the TypeScript source and the workflow files) and by
GitHub's dependency review, which fails a pull request that adds a dependency with a known
vulnerability of moderate severity or higher. Secret scanning and push protection are switched on.

## Dependency audit in CI
A workflow runs `npm audit` on production dependencies and fails on critical advisories, and runs
`npm audit signatures` to verify registry signatures. It runs on pull requests, on pushes to master
and weekly. High and moderate advisories are tracked through Dependabot alerts and documented in
`docs/AUDIT.md`.
