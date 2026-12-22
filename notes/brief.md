# peerfix: Project Brief (Phase 0), 2026-12-21

## Problem
npm install fails with ERESOLVE when packages need incompatible versions of a third.
npm explains the conflict but does not search for a working version set. It suggests
--force or --legacy-peer-deps, which can leave a broken tree.

## Evidence
- 17 failing cases built and re-confirmed on 2026-12-21 (all 17 fail with ERESOLVE).
- 15 of 17 have a known fix verified by a dry-run install; 015 has no solution; 005 had no verified fix.
- Source: 2 cases from real npm bug reports (npm/cli 7022, 9324); 15 are common real
  package combinations verified on this machine. They lean toward "newer main package vs older plugin".

## Competitors (strict check: manifest changed AND a strict dry-run install passes)
- check-peer-dependencies 5.0.0 (needs install first): 9 of 15 fixable cases verified.
  7 of the 9 downgrade a package the user chose. Failed all 5 React 19 cases and the lockfile case.
- EPD 1.4.0: 0 verified. Reported no conflicts, fell back to --legacy-peer-deps; fix only reformatted package.json.
- peer-dep-helper 1.1.0: 0 verified. Crashes without a real terminal; with one it found no issues.
- npm: explains only; suggests bypass flags.

## Gap
No tested tool (a) works directly on a failed install, (b) tries upgrading the OTHER package
instead of downgrading the user's, (c) ranks fixes by smallest change, (d) clearly says
when no solution exists.

## Decision
GO, differentiated.

## Proposed v1 target
Verified fix on at least 13 of 15 fixable cases, usually 1 change; never silently downgrade a
user-chosen package; say clearly when no solution exists.

## Limits of this evidence
- Mostly assistant-suggested cases; add 3 to 5 real-report cases before the end of Phase 2.
- Default commands only; dry-run installability, not runtime behaviour.

## Name check
npm: "peerfix" is not registered (E404 on 2026-12-21). GitHub search still to do.

## Technical feasibility (Arborist probe, 2026-12-21)
buildIdealTree() throws ERESOLVE for cases 001, 003, 015 with fields: code, current,
currentEdge, edge, strictPeerDeps, force. It reports only one conflicting edge, so the
solver must explore the wider tree itself.
