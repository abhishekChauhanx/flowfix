import Arborist from "@npmcli/arborist";

const node = (n) =>
  n && { name: n.name, version: n.version, keys: Object.keys(n).slice(0, 10) };

const [dir, before] = process.argv.slice(2);
const arb = new Arborist({ path: dir, ignoreScripts: true, audit: false, fund: false,
  ...(before ? { before: new Date(before) } : {}) });
try {
  await arb.buildIdealTree();
  console.log("OK (no conflict)");
} catch (e) {
  console.log("dep:", JSON.stringify(node(e.dep)));
  console.log("current:", JSON.stringify(node(e.current)));
  console.log("peerConflict.current:", JSON.stringify(node(e.peerConflict?.current)));
  console.log("peerConflict.peer:", JSON.stringify(node(e.peerConflict?.peer)));
  for (const [name, edge] of e.dep?.edgesOut ?? [])
    if (String(edge.type).startsWith("peer")) console.log("dep peer edge:", name, edge.spec, edge.type);
}
