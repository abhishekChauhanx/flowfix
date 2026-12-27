# flowfix: Requirements (MVP / v1.0)

## In scope
- npm only. One command: `flowfix fix` (plus `--json`, `--apply`, `--offline`).
- Detect an ERESOLVE failure without installing anything.
- Find the smallest verified set of changes that makes the install pass.
- Print the exact command or overrides block, with a plain-language explanation.
- Say clearly when no safe solution exists.

## Out of scope for v1.0
- yarn and pnpm, GitHub Action, web UI, AI features, telemetry.
- Guaranteeing the app works at runtime (we verify installability only).

## Must-have behaviours (learned in Phase 0)
1. Work directly on a failed install (no --legacy-peer-deps workaround first).
2. Consider upgrading the OTHER package, not only changing the user's.
3. Never silently downgrade a package the user chose; if it is the only option, say so.
4. Prefer the smallest change; show up to 3 alternatives.
5. Verify every proposed fix with a real dry-run before showing it.
6. Case 015 style (no solution) must produce a clear "no solution" message.

## Exit codes
0 = nothing to fix or verified fix found; 1 = conflict, no verified fix;
2 = usage error; 3 = network or environment error.

## Success target for v1.0
Verified fix on at least 13 of the 15 fixable cases in cases/, usually with 1 change.

## Unexpected errors
Exit code 3 also covers unexpected internal errors, including errors thrown inside dependencies.
FlowFix prints one short line to stderr; `FLOWFIX_DEBUG=1` adds the stack trace.

## Projects FlowFix refuses
By default FlowFix exits with code 2, without analysing, when package.json has a dependency that
does not come from the npm registry (git, URL, local file or folder) in dependencies,
devDependencies, optionalDependencies, peerDependencies or overrides. `--allow-non-registry`
lifts this, except for specs npm cannot read (such as `workspace:*` or `link:`), which are always
refused. Projects with `workspaces` are analysed with a warning: only the root is checked.

## Blocked sources
Exit code 2 also covers a blocked fetch: npm's resolver wanted a git, URL, file or folder source
that FlowFix did not allow (for example one hidden inside a dependency). FlowFix prints which
package asked for it.
