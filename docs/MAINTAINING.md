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

## Vulnerability triage
- The `Security` workflow fails on a critical advisory in production dependencies and on invalid
  registry signatures. High and moderate advisories arrive as Dependabot alerts.
- Test fixtures under `cases/` keep old, sometimes vulnerable, versions on purpose and are never
  installed. Do not merge Dependabot pull requests that touch `cases/`: they would change the
  benchmark. Close them and dismiss their alerts as "not used", with a comment:

      gh api "repos/OWNER/REPO/dependabot/alerts?state=open&per_page=100" --paginate \
        --jq '.[] | select(.dependency.manifest_path | startswith("cases/")) | .number' | while read -r n; do
        gh api -X PATCH "repos/OWNER/REPO/dependabot/alerts/$n" -f state=dismissed \
          -f dismissed_reason=not_used -f dismissed_comment="Test fixture under cases/." --silent
      done

- The alerts that matter are those on the root `package-lock.json`. Review each against
  docs/AUDIT.md, and dismiss only with a written reason.

## Branch protection
`master` is protected by a ruleset: no force-push, no deletion, and changes only through a pull
request whose checks pass: test (22), test (24), dependency vulnerabilities, dependency review,
analyze (javascript-typescript) and analyze (actions). Merge with `gh pr merge --merge` after the
checks are green. To lift the rule in an emergency:
`gh api repos/OWNER/REPO/rulesets` (find the id), then `gh api -X DELETE repos/OWNER/REPO/rulesets/ID`.

## The scripts folder
`scripts/` has no manifest of its own: the helper scripts use Node's built-in modules or the
repository's root dependencies. Do not add a `package.json` there; it creates a second set of
dependency alerts.

## Hold-out evaluation
`holdout/README.md` has the rules. The number in the README must come from a hold-out run made on a
clean commit (`node scripts/holdout-run.mjs`, results in `holdout/RESULTS.md`), with its confidence
interval. Running the same script on `cases/` (the development set) checks the tooling itself.
