import npa from "npm-package-arg";
import { isAbsolute } from "node:path";
import type { Manifest } from "./types.js";

export type NonRegistryKind = "git" | "remote" | "file" | "directory" | "unsupported";
export type Finding = { name: string; spec: string; where: string; kind: NonRegistryKind };
export type GuardResult = { findings: Finding[]; warnings: string[] };

const SECTIONS = ["dependencies", "devDependencies", "optionalDependencies", "peerDependencies"];

// Which kind of source does this spec point at? null means the npm registry.
function classify(name: string, spec: unknown): NonRegistryKind | null {
  if (typeof spec !== "string") return "unsupported";
  try {
    switch (npa.resolve(name, spec).type) {
      case "git":
        return "git";
      case "remote":
        return "remote";
      case "file":
        return "file";
      case "directory":
        return "directory";
      default:
        return null; // version, range, tag and alias all come from the registry
    }
  } catch {
    return "unsupported"; // npm cannot read it either (for example workspace:* or link:)
  }
}

function walkOverrides(node: unknown, label: string, out: Finding[]): void {
  if (typeof node === "string") {
    if (node.startsWith("$")) return; // a reference to one of the project's own dependencies
    const kind = classify("override", node);
    if (kind) out.push({ name: label, spec: node, where: "overrides", kind });
    return;
  }
  if (node && typeof node === "object") {
    for (const [key, value] of Object.entries(node as Record<string, unknown>)) {
      walkOverrides(value, key === "." ? label : label ? `${label} > ${key}` : key, out);
    }
  }
}

// Finds dependencies that do not come from the npm registry, and notes about unsupported features.
export function checkManifest(manifest: Manifest): GuardResult {
  const findings: Finding[] = [];
  for (const section of SECTIONS) {
    const deps = manifest?.[section];
    if (!deps || typeof deps !== "object") continue;
    for (const [name, spec] of Object.entries(deps)) {
      const kind = classify(name, spec);
      if (kind) findings.push({ name, spec: String(spec), where: section, kind });
    }
  }
  walkOverrides(manifest?.overrides, "", findings);

  const warnings: string[] = [];
  if (manifest?.workspaces) {
    warnings.push(
      "This project uses workspaces. FlowFix reads only the root package.json, so conflicts inside workspace packages are not checked.",
    );
  }
  return { findings, warnings };
}

// Findings that stop the analysis. The flag lifts everything except specs npm cannot read.
export function mustRefuse(findings: Finding[], allowNonRegistry: boolean): Finding[] {
  return findings.filter((f) => f.kind === "unsupported" || !allowNonRegistry);
}

// Text from a project we do not trust must not be able to drive the terminal.
function safeText(text: string, max = 120): string {
  const clean = String(text).replace(/[\u0000-\u001f\u007f-\u009f]/g, "?");
  return clean.length > max ? clean.slice(0, max) + "..." : clean;
}

const LABEL: Record<NonRegistryKind, string> = {
  git: "git repository",
  remote: "download URL",
  file: "local archive file",
  directory: "local folder",
  unsupported: "not understood by npm",
};

export function refusalLines(findings: Finding[]): string[] {
  const lines = [
    "FlowFix did not analyse this project because some dependencies do not come from the npm registry:",
  ];
  for (const f of findings.slice(0, 10)) {
    lines.push(`  - ${safeText(f.name)} (${f.where}): ${safeText(f.spec)} [${LABEL[f.kind]}]`);
  }
  if (findings.length > 10) lines.push(`  ... and ${findings.length - 10} more`);

  const kinds = new Set(findings.map((f) => f.kind));
  lines.push("");
  if (kinds.has("git") || kinds.has("remote") || kinds.has("file")) {
    lines.push(
      "To resolve these, npm's libraries clone repositories or unpack archives. FlowFix cannot make that safe for projects you do not trust (see SECURITY.md).",
    );
  }
  if (findings.some(isRelativePath)) {
    lines.push(
      "FlowFix works on a temporary copy of package.json, so relative paths such as file:../x do not point to the right place. Use an absolute path or a registry version.",
    );
  }
  if (kinds.has("unsupported")) {
    lines.push(
      "npm cannot resolve some of these (for example pnpm or yarn syntax such as workspace:* or link:).",
    );
  } else {
    lines.push("If you trust these sources, run again with --allow-non-registry.");
  }
  return lines;
}

// A relative path points somewhere else once FlowFix works on its temporary copy.
export function isRelativePath(f: Finding): boolean {
  if (f.kind !== "file" && f.kind !== "directory") return false;
  const path = f.spec.replace(/^file:/, "");
  return !(isAbsolute(path) || path.startsWith("~"));
}

const BLOCKED_LABEL: Record<string, string> = {
  EALLOWGIT: "a git repository",
  EALLOWREMOTE: "a download URL",
  EALLOWFILE: "a local archive file",
  EALLOWDIRECTORY: "a local folder",
};

// What to say when npm's resolver wanted a source outside the registry that FlowFix did not allow.
export function blockedLines(b: { code: string; package?: string }): string[] {
  const what = BLOCKED_LABEL[b.code] ?? "a source outside the npm registry";
  return [
    `FlowFix stopped: npm tried to fetch ${what}, which is not from the npm registry${b.package ? ` (${safeText(b.package)})` : ""}.`,
    "This source is required by a dependency of one of your dependencies. FlowFix only allows such sources when they are written in your own package.json and you pass --allow-non-registry, because this is where npm's libraries unpack archives (see SECURITY.md).",
    "Update or replace the package that pulls it in, or run FlowFix in an isolated environment.",
  ];
}
