# Security policy

## Reporting a vulnerability
Please do not open a public issue. Use GitHub's private reporting: open the repository's
Security tab and choose "Report a vulnerability".

## What FlowFix does with your project
- Reads `package.json` (and `package-lock.json` if present) from the folder you point it at.
- Copies them into a temporary folder and asks npm's own resolver (`@npmcli/arborist`) to build
  a dependency tree there, with install scripts switched off.
- Contacts the public npm registry to read package metadata. Private registries and `.npmrc`
  settings are not supported yet.
- Changes your project only when you pass `--apply`, and then only `package.json`.
- Sends no telemetry.

## What has not been verified
- Whether npm's libraries run a git dependency's `prepare` script while resolving it. Until this
  is measured, treat git dependencies as able to run code.

## Known advisories in dependencies (measured 2026-12-24, FlowFix 0.0.1)
`npm audit --omit=dev` reports 3 advisories in libraries that npm's own packages pin:

| Library | Pulled in by | Flagged versions | What we measured |
|---|---|---|---|
| tar 7.5.24 | pacote 22.0.2 (requires tar ^7.4.3) | 8.0.1 and older (all 7.x) | Never called for projects whose dependencies all come from the npm registry. Called (twice) when the project depends on a tarball, whether a URL or a local file. |
| minimatch 10.2.6 | @npmcli/arborist 10.0.5 (requires ^10.0.3) | 7.0.0 to 11.0.7 | Never called in any scenario we traced, including a project with `workspaces`. |

Both parents were at their latest release when we checked, so there is no upstream version to
upgrade to. Forcing `tar` 8 with an npm override makes pacote 22.0.2 crash when it unpacks an
archive, and npm ignores `overrides` for people who install FlowFix anyway. Details and
reproduction steps are in `docs/AUDIT.md`.

## Using FlowFix safely
- By default FlowFix refuses projects that have git, URL or file dependencies (it checks
  dependencies, devDependencies, optionalDependencies, peerDependencies and overrides), because
  analysing one makes npm's libraries unpack an archive with the flagged `tar`. The
  `--allow-non-registry` flag lifts this. Dependencies of your dependencies are not checked.
- Run FlowFix only on projects you trust.
- For code you do not trust, run FlowFix inside a throwaway container or virtual machine.
- Dependencies are watched by Dependabot, and we update when upstream releases a fix.
