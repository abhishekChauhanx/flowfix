# flowfix: Solver Design

## Pipeline
1. Detect: copy the manifest to a temp folder, run Arborist buildIdealTree().
   If it throws ERESOLVE, read err.edge, err.current, err.currentEdge.
2. Suspects: the package that needs the version (edge.from), the package it needs
   (edge.name), and the user's direct dependencies that pull them in.
3. Candidates: fetch registry metadata (all versions with peerDependencies), cached on disk.
   For each suspect keep a window of recent stable, non-deprecated versions.
4. Search: try 1 change first, then 2, then 3. Check peer ranges using metadata only.
5. Score: lower is better (src/score.ts). Rank all valid combinations.
6. Verify: re-run Arborist with the top 3 candidates applied in the temp folder. Keep only passes.
7. Report: best fix, up to 2 alternatives, and a plain-language reason.

## Candidate rules (from Phase 0 evidence)
- Include newer versions of the package that has the old peer range (case 006: upgrade the plugin).
- Include older versions of the package that has the new peer range (case 001: older @angular/common).
- Changing a package the user chose (direct) is allowed but costs more; lowering its MAJOR costs most.
- When the best fix lowers a user-chosen major, say so clearly in the output.

## Why not copy check-peer-dependencies
It only changes the peers themselves and often downgrades the user's package
(7 of its 9 fixes in Phase 0). It cannot upgrade the other side (React 19 cases 003, 010, 011, 013, 014).

## Open questions
- Which Arborist options give a reliable dry-run? (check in Phase 2)
- How to handle workspaces and overrides? (Phase 4)

## Deprecated versions and floors (added after Phase 0 case 005)
- Versions that maintainers marked deprecated are still candidates. Some real fixes exist only
  there (every ESLint 8.x release is deprecated). They cost +6 in scoring, so a healthy version
  always wins when one exists, and the report says when a fix uses one.
- Within one major line the newest healthy version is preferred over a deprecated one.
- When the package that has the requirement is one the user wrote in package.json, the solver never
  proposes a version below the one the user chose. Older versions are allowed only for packages
  npm pulled in on its own (case 001).
- Alternatives that lower a user-chosen package by 2 or more major versions are hidden from the
  list and counted instead.

## Guard against non-registry dependencies (added after the 2026-12-24 audit)
- Classification uses npm-package-arg (the library npm itself uses): git, remote, file and
  directory are non-registry; version, range, tag and alias are registry; a spec that makes it
  throw is "unsupported".
- Reason: for these sources npm's libraries clone or unpack archives, which is the only place the
  flagged `tar` runs (docs/AUDIT.md).
- Limits: dependencies of dependencies are not inspected, and relative `file:` paths cannot work in
  FlowFix's temporary copy anyway.
- Text from the project is cleaned of control characters and truncated before it is printed.

## Restricting what npm may fetch (added 2026-12-26)
- detectManifest passes allowGit, allowRemote, allowFile and allowDirectory to Arborist:
  `none` by default, `root` with --allow-non-registry.
- A fetch that is not allowed raises EALLOW* inside pacote. It becomes the detect status
  "blocked". On the first check it ends the run (exit 2); on a candidate fix it only skips that
  candidate and says why.

## Search limits
- After the first verified fix, at most 3 more checks are spent on alternatives (`maxExtraChecks`).
  This is a safety limit, not a speed-up: measured on 2026-12-31, the number of checks on cases 004,
  006, 008, 010 and 014 was the same before and after (3, 4, 3, 4 and 6). Case 004 needs only 3
  checks, so its run time comes from the cost of each check (a full resolution of about 1,300
  packages), not from the number of checks.
- The whole search stops after 2 minutes (`timeLimitMs`). If no fix was found by then, the result
  says the time limit was reached, and the command line prints a note.

## Risky options are not verified once a safe fix exists
A risky option (it lowers a package you chose by 2 or more major versions) is never recommended
and is hidden from the output. Once a safe fix has been verified, the solver therefore skips
verifying risky ones. A risky option is still verified when nothing safer was found.
Measured on case 004 (2026-12-31): each successful full resolution costs 10 to 20 seconds
(a failing one about 2 seconds), and the skipped option was one such resolution.

## Measured run times (case 004, the largest development case)
Create React App, about 1,300 packages, measured at the turn of 2026/2027 on one machine. Runs
of the whole command: 67 s after a long idle period (npm downloads metadata), then 14.5 s and
22.6 s. One successful full resolution costs about 10 to 18 s and a failing one about 2 s, so a
fix on a project this size takes two or three resolutions. The goal "under 30 seconds with a warm
cache" holds; a cold first run can take about a minute.
