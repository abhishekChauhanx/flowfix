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
