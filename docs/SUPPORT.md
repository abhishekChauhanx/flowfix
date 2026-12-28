# Supported Node.js versions

flowfix runs on Node.js 22.22.2 or newer (22.x, 24.15+ and 26+).
These are the same limits as its runtime dependencies (@npmcli/arborist and pacote).
Node.js 20 is not supported: it reached end of life in April 2026.
CI tests Node 22 and 24.

Type definitions come from `@types/node` 22, so code that uses a Node API missing from Node 22
does not compile. See `docs/MAINTAINING.md`.
