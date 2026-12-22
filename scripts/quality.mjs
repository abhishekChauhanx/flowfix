import { readFileSync, readdirSync } from "node:fs";

const SECTIONS = ["dependencies", "devDependencies", "peerDependencies",
                  "optionalDependencies", "overrides"];
const major = (v) => {
  const m = /(\d+)\.\d+/.exec(String(v)) || /^[\^~>=\s]*(\d+)/.exec(String(v));
  return m ? Number(m[1]) : NaN;
};
const flat = (p) => {
  const o = {};
  for (const s of SECTIONS)
    for (const [k, v] of Object.entries(p[s] || {}))
      if (typeof v === "string") o[`${s}:${k}`] = v;
  return o;
};

console.log("| case | tool | added / changed / removed | major downgrades |");
console.log("|---|---|---|---|");
for (const f of readdirSync("notes/runs").sort().filter((n) => n.endsWith(".package.json"))) {
  const [c, rest] = f.split("__");
  const tool = rest.replace(".package.json", "");
  const before = flat(JSON.parse(readFileSync(`cases/${c}/package.json`, "utf8")));
  const after = flat(JSON.parse(readFileSync(`notes/runs/${f}`, "utf8")));
  const added = Object.keys(after).filter((k) => !(k in before));
  const removed = Object.keys(before).filter((k) => !(k in after));
  const changed = Object.keys(after).filter((k) => k in before && before[k] !== after[k]);
  const down = changed.filter((k) => major(after[k]) < major(before[k]))
    .map((k) => `${k.split(":")[1]} ${before[k]} -> ${after[k]}`);
  if (added.length + removed.length + changed.length === 0) continue;
  console.log(`| ${c} | ${tool} | +${added.length} ~${changed.length} -${removed.length} | ${down.join("; ") || "-"} |`);
}
