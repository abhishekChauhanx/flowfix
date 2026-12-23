# peerfix: Solver Design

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
