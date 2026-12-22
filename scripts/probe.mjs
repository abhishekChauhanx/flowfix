import Arborist from "@npmcli/arborist";

for (const dir of process.argv.slice(2)) {
  const arb = new Arborist({ path: dir, ignoreScripts: true, audit: false, fund: false });
  try {
    await arb.buildIdealTree();
    console.log(dir, "-> OK (no conflict)");
  } catch (e) {
    console.log(dir, "-> code:", e.code);
    console.log("  fields:", Object.keys(e).join(", "));
    console.log("  edge:", e.edge?.name, "needs", e.edge?.spec, "from", e.edge?.from?.name);
    console.log("  current:", e.current?.name, e.current?.version);
  }
}
