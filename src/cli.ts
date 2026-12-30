#!/usr/bin/env node
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import {
  VERSION,
  solveProject,
  applyChanges,
  describeConflict,
  describeChange,
  installCommands,
  warningsFor,
  deprecatedNotes,
  riskyReasons,
  unsolvedAdvice,
  refusalLines,
  blockedLines,
} from "./index.js";
import { writeSync } from "node:fs";
import type { EventEmitter } from "node:events";
import { installCrashHandlers } from "./crash.js";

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
    console.log(`flowfix ${VERSION}\n\nUsage: flowfix fix [--path DIR] [--before YYYY-MM-DD] [--apply] [--allow-non-registry]`);
    return args.length === 0 ? 0 : 2;
  }

  const dir = option(args, "--path") ?? process.cwd();
  const before = option(args, "--before") ?? (process.env.FLOWFIX_BEFORE || undefined);
  const allowNonRegistry = args.includes("--allow-non-registry");
  const result = await solveProject(dir, {
    ...(before ? { before: new Date(before) } : {}),
    allowNonRegistry,
  });
  for (const w of result.warnings ?? []) console.log(`Note: ${w}`);
  if (result.status === "refused") {
    for (const line of refusalLines(result.findings)) console.error(line);
    return 2;
  }
  if (result.status === "blocked") {
    for (const line of blockedLines(result)) console.error(line);
    return 2;
  }

  if (result.status === "no-conflict") {
    console.log("No conflict found. Nothing to fix.");
    return 0;
  }
  if (result.status === "error") {
    console.error(`Could not analyse the project: ${result.message}`);
    return 3;
  }

  console.log("Conflict found (ERESOLVE)");
  console.log(`  ${describeConflict(result.conflict)}\n`);

  if (result.status === "unsolved") {
    console.log(`No verified fix found (${result.detections} combinations checked).`);
    if (result.timedOut) console.log("The search stopped at its time limit, so a fix may exist that was not tried.");
    for (const e of result.errors) console.log("Note: npm could not finish checking one option: " + e);
    for (const line of unsolvedAdvice(result.conflict)) console.log(line);
    return 1;
  }

  const recommended = result.solutions.find((s) => riskyReasons(s.changes).length === 0);

  if (!recommended) {
    const [only] = result.solutions;
    const owner = result.conflict.needer?.name;
    console.log("No recommended fix.");
    console.log("The only option that installs would be risky:");
    for (const reason of riskyReasons(only.changes)) console.log(`  - ${reason}`);
    console.log("\nOption (not recommended):");
    for (const c of only.changes) console.log(`  ${describeChange(c)}`);
    if (owner) console.log(`\nA better route may be to ask the maintainers of ${owner} to support the version you use.`);
    return 1;
  }

  const n = recommended.changes.length;
  console.log(`Best fix (verified with a dry-run install, ${n} change${n === 1 ? "" : "s"}):`);
  for (const c of recommended.changes) console.log(`  ${describeChange(c)}`);
  console.log("\nRun:");
  for (const cmd of installCommands(recommended.changes, result.manifest)) console.log(`  ${cmd}`);
  for (const w of warningsFor(recommended.changes)) console.log(`\nNote: ${w}`);
  for (const d of deprecatedNotes(recommended.changes)) console.log(`\nNote: ${d}`);

  const others = result.solutions.filter((s) => s !== recommended);
  const shown = others.filter((s) => riskyReasons(s.changes).length === 0);
  const hidden = others.length - shown.length;
  if (shown.length) {
    console.log("\nOther verified options:");
    for (const o of shown) console.log(`  - ${o.changes.map(describeChange).join("; ")}`);
  }
  if (hidden) {
    console.log(
      `\n(${hidden} more option${hidden === 1 ? "" : "s"} hidden: they lower packages you chose by 2 or more major versions.)`,
    );
  }

  if (args.includes("--apply")) {
    const next = applyChanges(result.manifest, recommended.changes);
    await writeFile(join(dir, "package.json"), JSON.stringify(next, null, 2) + "\n");
    console.log("\nApplied to package.json. Now run: npm install");
  } else {
    console.log("\nThis checks that the install resolves. Run your tests before committing.");
  }
  return 0;
}

const handleCrash = installCrashHandlers({
  on: (event, handler) => {
    (process as unknown as EventEmitter).on(event, handler);
  },
  exit: (code) => {
    process.exit(code);
  },
  write: (text) => {
    try {
      writeSync(2, text);
    } catch {
      // stderr is closed: nothing more we can do
    }
  },
  debug: Boolean(process.env.FLOWFIX_DEBUG),
});

main().then((code) => process.exit(code), handleCrash);
