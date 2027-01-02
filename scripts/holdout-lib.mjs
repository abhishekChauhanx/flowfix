// Pure helpers for the hold-out evaluation (no files, no network).

// 95 percent Wilson score interval for k successes out of n.
export function wilson(k, n, z = 1.96) {
  if (n === 0) return [0, 1];
  const p = k / n;
  const denom = 1 + (z * z) / n;
  const centre = p + (z * z) / (2 * n);
  const margin = z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n));
  return [Math.max(0, (centre - margin) / denom), Math.min(1, (centre + margin) / denom)];
}

export function percent(x) {
  return Math.round(x * 100) + "%";
}

// What happened when the command line ran, from its exit code and its text.
export function classify(status, text) {
  if (status === null) return "timeout";
  if (status === 0 && text.includes("Best fix")) return "fix";
  if (status === 0 && text.includes("No conflict found")) return "no-conflict";
  if (status === 1 && text.includes("No recommended fix")) return "risky-only";
  if (status === 1 && text.includes("No verified fix found")) return "no-fix";
  if (status === 2) return "refused";
  if (status === 3) return "error";
  return "other";
}

const SECTIONS = ["dependencies", "devDependencies", "optionalDependencies"];

// The differences between two manifests, as { name, from, to }.
export function diffManifests(before, after) {
  const out = [];
  for (const section of SECTIONS) {
    const a = before?.[section] ?? {};
    const b = after?.[section] ?? {};
    for (const name of new Set([...Object.keys(a), ...Object.keys(b)])) {
      if (a[name] !== b[name]) out.push({ name, from: a[name] ?? null, to: b[name] ?? null });
    }
  }
  return out;
}

function major(spec) {
  const text = String(spec ?? "");
  const m = /(\d+)\.\d+/.exec(text) ?? /^[^\d]*(\d+)/.exec(text);
  return m ? Number(m[1]) : NaN;
}

// True when a package that was already listed ends up on a lower major version.
export function lowersMajor(c) {
  return c.from !== null && c.to !== null && major(c.to) < major(c.from);
}

export function describeChange(c) {
  return `${c.name}: ${c.from ?? "(new)"} -> ${c.to ?? "(removed)"}${lowersMajor(c) ? " [lowers]" : ""}`;
}

// One value for a markdown table cell: backslashes first, then pipes, and line breaks flattened.
export function mdCell(s) {
  return String(s)
    .replace(/\\/g, "\\\\")
    .replace(/\|/g, "\\|")
    .replace(/\r?\n/g, " ");
}

const LINE_PREFIX = /^\s*(?:npm (?:error|ERR!|warn)|\d+ (?:error|verbose stack|warn))\s?/;
const BOX = /[│├└─┬┴┐┘┌┤┼]/g;
const ROOT_LINE = /^(?:(dev|optional|peer|peerOptional)\s+)?((?:@[\w.~-]+\/)?[\w.~-]+)@"([^"]*)"\s+from the root project$/;

// Rebuilds the root project's dependencies from the lines of an ERESOLVE log that end with
// "from the root project". npm lists only the packages involved in the conflict and shortens
// long lists, so the result can be incomplete.
export function rootDependenciesFromLog(text) {
  const found = { dependencies: {}, devDependencies: {}, optionalDependencies: {} };
  let name = null;
  for (const raw of String(text).replace(/\u001b\[[0-9;]*m/g, "").split(/\r?\n/)) {
    const line = raw.replace(LINE_PREFIX, "").replace(BOX, " ").trim();
    const resolving = /^While resolving:\s+(\S+)@\S+$/.exec(line);
    if (resolving && name === null) name = resolving[1];
    const m = ROOT_LINE.exec(line);
    if (!m) continue;
    const [, kind, pkg, spec] = m;
    if (kind === "peer" || kind === "peerOptional") continue; // the root's own peers are not installed dependencies
    const section =
      kind === "dev" ? "devDependencies" : kind === "optional" ? "optionalDependencies" : "dependencies";
    found[section][pkg] = spec;
  }
  const manifest = { name: name ?? "reconstructed", version: "1.0.0" };
  for (const [section, deps] of Object.entries(found)) {
    if (Object.keys(deps).length > 0) manifest[section] = deps;
  }
  return manifest;
}

export function hasRootDependencies(manifest) {
  return ["dependencies", "devDependencies", "optionalDependencies"].some(
    (s) => Object.keys((manifest && manifest[s]) ?? {}).length > 0,
  );
}
