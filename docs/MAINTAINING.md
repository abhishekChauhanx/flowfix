# Maintaining FlowFix

## Dependency updates
- Dependabot opens pull requests weekly. Minor and patch updates of development tools arrive as
  one grouped pull request; major updates arrive one by one; runtime dependencies stay separate.
- `@types/node` stays on major 22, our minimum supported Node. Dependabot ignores its major bumps.
  When the minimum Node changes, change `engines`, the CI matrix and this pin together.
- Before merging any update:
  1. CI is green on Node 22 and Node 24.
  2. For `@npmcli/arborist`, `pacote`, `tar`, `minimatch` or `npm-package-arg`: run
     `npm run test:net` and read `docs/AUDIT.md`. The offline archive test must still pass.
  3. Merge nothing whose CI result you have not seen.

## Checks that do not run in CI
- `npm run test:net` talks to the real npm registry (about 3 minutes). Results depend on what
  is published that day, so it is run by hand before a release.
- Node 22 locally: copy the repository with `git archive`, then run `npm ci`, `npm test` and
  `npm run build` in a `node:22` container.

## Code scanning and dependency review
- `CodeQL` analyses the TypeScript source and the workflow files on every pull request, on pushes
  to master, and weekly. Results are in the repository's Security tab (Code scanning).
- `Dependency review` fails a pull request that adds or upgrades to a dependency with a known
  vulnerability of moderate severity or higher (runtime or development). It looks only at what the
  pull request changes, so the accepted advisories in docs/audit-baseline.json do not trigger it.
- Required checks (for the branch rule on master): `test (22)`, `test (24)`,
  `dependency vulnerabilities`, `dependency review`, `analyze (javascript-typescript)`,
  `analyze (actions)`.
- If CodeQL reports something: read the alert, fix it in code, or dismiss it in the Security tab
  with a written reason. Do not dismiss without a reason.
