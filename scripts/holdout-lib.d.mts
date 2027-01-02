export type Change = { name: string; from: string | null; to: string | null };
export function wilson(k: number, n: number, z?: number): [number, number];
export function percent(x: number): string;
export function classify(status: number | null, text: string): string;
export function diffManifests(before: unknown, after: unknown): Change[];
export function lowersMajor(c: Change): boolean;
export function describeChange(c: Change): string;
export function mdCell(s: unknown): string;
