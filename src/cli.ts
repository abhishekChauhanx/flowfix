#!/usr/bin/env node
import { VERSION, detectConflict, describeConflict } from "./index.js";

function option(args: string[], name: string): string | undefined {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
}

async function main(): Promise<number> {
  const args = process.argv.slice(2);
  if (args.includes("--version") || args.includes("-v")) {
    console.log(VERSION);
    return 0;
  }
  if (args[0] !== "fix") {
    console.log(`peerfix ${VERSION}\n\nUsage: peerfix fix [--path DIR] [--before YYYY-MM-DD]`);
    return args.length === 0 ? 0 : 2;
  }

  const dir = option(args, "--path") ?? process.cwd();
  const before = option(args, "--before");
  const result = await detectConflict(dir, before ? { before: new Date(before) } : {});

  if (result.status === "ok") {
    console.log("No conflict found. Nothing to fix.");
    return 0;
  }
  if (result.status === "error") {
    console.error(`Could not analyse the project: ${result.message}`);
    return 3;
  }
  console.log("Conflict found (ERESOLVE)");
  console.log(`  ${describeConflict(result.conflict)}`);
  console.log("\nThe fix search is not built yet. This is the first step.");
  return 1;
}

main().then((code) => process.exit(code));
