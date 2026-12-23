import Arborist from "@npmcli/arborist";

const brief = (v) =>
  v && typeof v === "object"
    ? { name: v.name, version: v.version, spec: v.spec, type: v.type,
        from: v.from?.name, keys: Object.keys(v).slice(0, 12) }
    : v;

const [dir, before] = process.argv.slice(2);
const arb = new Arborist({ path: dir, ignoreScripts: true, audit: false, fund: false,
  ...(before ? { before: new Date(before) } : {}) });
try {
  await arb.buildIdealTree();
  console.log("OK (no conflict)");
} catch (e) {
  console.log("code:", e.code);
  for (const k of Object.keys(e)) console.log(k + ":", JSON.stringify(brief(e[k])));
}
