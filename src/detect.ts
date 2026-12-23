import Arborist from "@npmcli/arborist";
import { mkdtemp, copyFile, rm, access, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Conflict, DetectResult, Manifest, PackageRef } from "./types.js";

export type DetectOptions = {
  before?: Date;     // resolve as the registry looked on this date (repeatable tests)
  lockfile?: string; // path to a package-lock.json to copy into the sandbox
};

async function exists(path: string): Promise<boolean> {
  try {
    await access(path);
    return true;
  } catch {
    return false;
  }
}

function ref(node: any): PackageRef | undefined {
  if (!node) return undefined;
  const name = node.name ?? node.packageName;
  if (!name) return undefined;
  return { name: String(name), version: String(node.version ?? "") };
}

// Turns the raw ERESOLVE error from Arborist into a clean, plain object.
export function toConflict(err: any): Conflict {
  const edge = err?.edge;
  return {
    code: "ERESOLVE",
    needer: ref(edge?.from),
    needed: edge
      ? { name: String(edge.name), spec: String(edge.spec), type: String(edge.type) }
      : undefined,
    current: ref(err?.current),
    currentNeeder: ref(err?.currentEdge?.from),
    fields: Object.keys(err ?? {}),
  };
}

// One readable sentence about the conflict.
export function describeConflict(c: Conflict): string {
  if (!c.needer || !c.needed) return "npm reports a dependency conflict (details not available).";
  const left = `${c.needer.name}@${c.needer.version} needs ${c.needed.name} ${c.needed.spec} (${c.needed.type})`;
  const right = c.current
    ? `, but ${c.current.name}@${c.current.version} is already in the tree`
    : "";
  return left + right + ".";
}

// Runs npm's own resolver on a manifest in a temporary folder. Never touches real files.
export async function detectManifest(
  manifest: Manifest,
  opts: DetectOptions = {},
): Promise<DetectResult> {
  const sandbox = await mkdtemp(join(tmpdir(), "peerfix-"));
  try {
    await writeFile(join(sandbox, "package.json"), JSON.stringify(manifest, null, 2));
    if (opts.lockfile) await copyFile(opts.lockfile, join(sandbox, "package-lock.json"));

    const arb = new Arborist({
      path: sandbox,
      ignoreScripts: true,
      audit: false,
      fund: false,
      ...(opts.before ? { before: opts.before } : {}),
    });
    await arb.buildIdealTree();
    return { status: "ok" };
  } catch (err: any) {
    if (err?.code === "ERESOLVE") return { status: "conflict", conflict: toConflict(err) };
    return { status: "error", message: String(err?.message ?? err) };
  } finally {
    await rm(sandbox, { recursive: true, force: true });
  }
}

// Same, but starting from a project folder.
export async function detectConflict(
  projectDir: string,
  opts: DetectOptions = {},
): Promise<DetectResult> {
  let manifest: Manifest;
  try {
    manifest = JSON.parse(await readFile(join(projectDir, "package.json"), "utf8"));
  } catch (err: any) {
    return {
      status: "error",
      message: `Cannot read package.json in ${projectDir}: ${err?.message ?? err}`,
    };
  }
  const lock = join(projectDir, "package-lock.json");
  return detectManifest(manifest, { ...opts, ...((await exists(lock)) ? { lockfile: lock } : {}) });
}
