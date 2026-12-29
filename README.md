# FlowFix

FlowFix finds a verified fix when `npm install` fails with `ERESOLVE`, the peer dependency conflict error.

npm explains the conflict and then suggests `--force` or `--legacy-peer-deps`, which can leave a broken dependency tree. FlowFix searches for the smallest set of version changes that makes the install resolve, checks every candidate with npm's own resolver, and prints the exact command to run.

## Example

A project uses ESLint 9 with an old plugin:

    $ flowfix fix
    Conflict found (ERESOLVE)
      eslint-plugin-react@7.33.2 needs eslint ^3 || ^4 || ^5 || ^6 || ^7 || ^8 (peer), but eslint@9.17.0 is already in the tree.

    Best fix (verified with a dry-run install, 1 change):
      eslint-plugin-react: 7.33.2 -> ^7.37.5

    Run:
      npm install -D eslint-plugin-react@^7.37.5

    Other verified options:
      - eslint: 9.17.0 -> ^8.57.1

    (1 more option hidden: they lower packages you chose by 2 or more major versions.)

FlowFix prefers upgrading the other package over lowering one you chose, and it says so when the only option that installs is risky.

## Status

Early version (0.0.1), not published to npm yet. On the 16 test projects in `cases/` that have a known fix, it finds a verified fix for 15. Those cases were used while building it, so treat the number as a development result, not a promise.

## Use

Build it from source (Node.js 22.22.2 or newer):

    git clone https://github.com/abhishekChauhanx/flowfix.git
    cd flowfix
    npm ci
    npm run build
    node dist/cli.js fix --path /path/to/your/project

Options:

    flowfix fix [--path DIR] [--before YYYY-MM-DD] [--apply] [--allow-non-registry]

- `--path DIR` project folder (default: the current folder)
- `--apply` write the recommended fix into `package.json`; then run `npm install`
- `--before DATE` resolve as the registry looked on that date, to reproduce an old conflict
- `--allow-non-registry` analyse a project that lists git, URL or file dependencies (see Safety)

Exit codes: 0 nothing to fix, or a fix was found. 1 a conflict was found but there is no recommended fix. 2 usage error, a refused project, or a blocked source. 3 the project could not be analysed, or an unexpected error (set `FLOWFIX_DEBUG=1` for the stack trace).

## Safety

- FlowFix never installs anything. It copies `package.json` (and the lockfile) to a temporary folder and asks npm's own resolver, with install scripts switched off, to work out the tree there.
- It contacts the public npm registry for package metadata, and sends no telemetry.
- It changes your project only with `--apply`, and then only `package.json`.
- By default it refuses a project that has git, URL or file dependencies, and tells npm's resolver not to fetch anything outside the registry. See [SECURITY.md](https://github.com/abhishekChauhanx/flowfix/blob/master/SECURITY.md) for what was measured, the known advisories in npm's own libraries, and how to report a vulnerability.

## Limits

- npm only (not yarn or pnpm). Only the root `package.json` is analysed; workspaces are not.
- Public npm registry only; private registries and `.npmrc` settings are not supported yet.
- "Verified" means the install resolves. It does not mean your code works with the new versions: run your tests.
- Conflicts caused by a lockfile that pins old versions are detected but not solved yet.

## Development

    npm ci
    npm test            # offline tests
    npm run test:net    # tests against the real registry (about 3 minutes)
    npm run build

See `docs/` for the design, the requirements and the dependency audit.

## Licence

MIT
