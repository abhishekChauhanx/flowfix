import { readFileSync } from "node:fs";

const rows = readFileSync("notes/runs.jsonl", "utf8").trim().split("\n")
  .filter(Boolean).map((l) => JSON.parse(l));
const last = new Map();
for (const r of rows) last.set(`${r.case}|${r.tool}`, r);
const cases = [...new Set(rows.map((r) => r.case))].sort();
const tools = [...new Set(rows.map((r) => r.tool))].sort();
const fixable = (c) => JSON.parse(readFileSync(`cases/${c}/case.json`, "utf8")).fixVerified;

console.log("| case | fixable | " + tools.join(" | ") + " |");
console.log("|---|---|" + tools.map(() => "---").join("|") + "|");
for (const c of cases)
  console.log(`| ${c} | ${fixable(c) ? "yes" : "no"} | ` +
    tools.map((t) => last.get(`${c}|${t}`)?.outcome ?? "-").join(" | ") + " |");

console.log("");
for (const t of tools) {
  const tested = cases.filter((c) => last.has(`${c}|${t}`) && fixable(c));
  const ok = tested.filter((c) => last.get(`${c}|${t}`).outcome === "VERIFIED");
  console.log(`${t}: ${ok.length} verified of ${tested.length} fixable cases tested`);
}
