export type Manifest = Record<string, unknown>;
export type Issue = {
  number: number;
  url: string;
  createdAt: string;
  title?: string;
  body?: string;
  repository?: { nameWithOwner?: string };
};
export type Chosen = { issue: Issue; manifest: Manifest; origin: "package.json" | "log"; key: string };
export type SelectOptions = { limit?: number; existing?: Set<string>; excludeOwner?: string };
export function countDeps(manifest: unknown): number;
export function codeBlocks(body: string): string[];
export function extractManifest(body: string): Manifest | null;
export function sanitizeManifest(manifest: unknown): Manifest;
export function hasNonRegistrySpec(manifest: unknown): boolean;
export function conflictKey(body: string): string | null;
export function slugFor(issue: Issue): string;
export function selectCandidates(
  issues: Issue[],
  options?: SelectOptions,
): { chosen: Chosen[]; skipped: Record<string, number> };
