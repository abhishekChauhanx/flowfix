# Hold-out cases

Real bug reports, collected to measure FlowFix on conflicts nobody tuned it for.

## Rules
1. Source: a public issue, discussion or forum post of an ERESOLVE failure where the reporter pasted
   the package.json (or the exact install command with versions) and the error. Not invented.
2. Decide to include a case BEFORE running FlowFix on it. Never drop a case because FlowFix fails.
3. Keep cases that npm itself cannot reproduce. They are counted as "not reproducible".
4. At most 2 cases per root cause (the same pair of packages).
5. Aim for 10 to 15, across ecosystems: Angular, Vue, Svelte, Storybook, Expo or React Native, Nx,
   webpack or Babel plugins, ESLint configs, test libraries.
6. Do not edit a manifest after adding it, and do not change FlowFix because of a hold-out result
   until the result is recorded. Once it is, the fixed cases are moved to cases/ and this round is
   "used": the next round needs new cases.
7. Lockfiles: if the report includes a package-lock.json, save it next to the manifest as lock.json
   (not package-lock.json, so scanners ignore it).

## Files
- holdout/NNN-name/manifest.json: the reporter's package.json (named manifest.json on purpose)
- holdout/NNN-name/case.json: source link, report date, reproduction result, the fix from the thread
- holdout/RESULTS.md: written by scripts/holdout-run.mjs

## Commands

    node scripts/holdout-add.mjs <slug> <package.json> <YYYY-MM-DD> <issue-url> [known fix from the thread]
    npm run build
    node scripts/holdout-run.mjs
