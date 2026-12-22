import { mkdirSync, writeFileSync, readdirSync, renameSync, appendFileSync, rmSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { join } from "node:path";

const BEFORE = "2026-12-21";
const BASE = ["--ignore-scripts", "--no-audit", "--no-fund"];
const R19 = { react: "19.0.0", "react-dom": "19.0.0" };

function npm(args, cwd) {
  const r = spawnSync("npm", args, {
    cwd, encoding: "utf8", shell: process.platform === "win32", timeout: 240000,
  });
  return { status: r.status, out: (r.stdout || "") + (r.stderr || "") };
}
function writePkg(dir, deps = {}, dev = {}) {
  writeFileSync(join(dir, "package.json"), JSON.stringify(
    { name: "case", version: "1.0.0", dependencies: deps, devDependencies: dev }, null, 2));
}

const candidates = [
  { slug: "rtl13-react19", type: "upgrade-multi",
    title: "Testing Library 13 with React 19",
    deps: { ...R19, "@testing-library/react": "13.4.0" },
    fix: ["@testing-library/react@16", "@testing-library/dom@10"] },
  { slug: "cra-typescript5", type: "downgrade",
    title: "react-scripts 5 with TypeScript 5",
    deps: { "react-scripts": "5.0.1", typescript: "5.4.5", react: "18.3.1", "react-dom": "18.3.1" },
    fix: ["typescript@4.9.5"] },
  { slug: "eslint9-airbnb-base", type: "downgrade",
    title: "airbnb-base config with ESLint 9",
    dev: { eslint: "9.17.0", "eslint-config-airbnb-base": "15.0.0", "eslint-plugin-import": "2.31.1" },
    fix: ["eslint@8.57.1"] },
  { slug: "eslint9-plugin-react-old", type: "upgrade-one",
    title: "old eslint-plugin-react with ESLint 9",
    dev: { eslint: "9.17.0", "eslint-plugin-react": "7.33.2" },
    fix: ["eslint-plugin-react@^7.37.0"] },
  { slug: "vite6-plugin-react3", type: "upgrade-one",
    title: "plugin-react 3 with Vite 6",
    dev: { vite: "6.0.3", "@vitejs/plugin-react": "3.1.0" },
    fix: ["@vitejs/plugin-react@^4.3.4"] },
  { slug: "jest30-tsjest-old", type: "upgrade-one",
    title: "old ts-jest with Jest 30",
    dev: { jest: "30.0.0", "ts-jest": "29.1.0", typescript: "5.5.4" },
    fix: ["ts-jest@^29.4.0"] },
  { slug: "ts6-tsjest", type: "unknown",
    title: "ts-jest with TypeScript 6",
    dev: { typescript: "6.0.3", jest: "29.7.0", "ts-jest": "29.2.5" },
    fix: ["ts-jest@^29.4.0"] },
  { slug: "next13-react19", type: "upgrade-one",
    title: "Next 13 with React 19",
    deps: { next: "13.5.6", ...R19 },
    fix: ["next@^15.1.0"] },
  { slug: "mui5-react19", type: "upgrade-one",
    title: "MUI 5 with React 19",
    deps: { "@mui/material": "5.15.0", "@emotion/react": "11.14.0", "@emotion/styled": "11.14.0", ...R19 },
    fix: ["@mui/material@^6.3.0"] },
  { slug: "angular17-material16", type: "upgrade-multi",
    title: "Angular 17 core with Material 16",
    deps: {
      "@angular/core": "17.0.0", "@angular/common": "17.0.0", "@angular/animations": "17.0.0",
      "@angular/forms": "17.0.0", "@angular/platform-browser": "17.0.0",
      rxjs: "7.8.1", "zone.js": "0.14.2", "@angular/material": "16.2.0", "@angular/cdk": "16.2.0" },
    fix: ["@angular/material@17.0.0", "@angular/cdk@17.0.0"] },
  { slug: "nestjs10-core-common11", type: "upgrade-one",
    title: "Nest core 10 with common 11",
    deps: { "@nestjs/core": "10.4.0", "@nestjs/common": "11.0.0", "reflect-metadata": "0.2.2", rxjs: "7.8.1" },
    fix: ["@nestjs/core@^11.0.0"] },
  { slug: "vue3-router3", type: "upgrade-one",
    title: "Vue 3 with vue-router 3",
    deps: { vue: "3.5.13", "vue-router": "3.6.5" },
    fix: ["vue-router@^4.4.5"] },
  { slug: "tanstack-query4-react19", type: "upgrade-one",
    title: "React Query 4 with React 19",
    deps: { ...R19, "@tanstack/react-query": "4.36.1" },
    fix: ["@tanstack/react-query@^5.62.0"] },
  { slug: "react-redux7-react19", type: "upgrade-multi",
    title: "react-redux 7 with React 19",
    deps: { ...R19, "react-redux": "7.2.9", redux: "4.2.1" },
    fix: ["react-redux@^9.1.2", "redux@^5.0.1"] },
  { slug: "enzyme-react16-adapter-react19", type: "no-solution",
    title: "enzyme React 16 adapter with React 19",
    deps: { ...R19, enzyme: "3.11.0", "enzyme-adapter-react-16": "1.15.8" },
    fix: [] },
  { slug: "tseslint-parser5-eslint9", type: "upgrade-one",
    title: "typescript-eslint parser 5 with ESLint 9",
    dev: { eslint: "9.17.0", "@typescript-eslint/parser": "5.62.0", typescript: "5.5.4" },
    fix: ["@typescript-eslint/parser@^8.18.0"] },
  { slug: "eslint9-plugin-import-old", type: "upgrade-one",
    title: "old eslint-plugin-import with ESLint 9",
    dev: { eslint: "9.17.0", "eslint-plugin-import": "2.29.1" },
    fix: ["eslint-plugin-import@^2.31.0"] },
  { slug: "eslint8to9-lockfile", type: "lockfile-upgrade",
    title: "ESLint 8 to 9 upgrade with locked old plugin",
    stage1: { before: "2024-01-15", dev: { eslint: "8.57.1", "eslint-plugin-react": "^7.33.2" } },
    dev: { eslint: "^9.17.0", "eslint-plugin-react": "^7.33.2" },
    fix: ["eslint-plugin-react@^7.37.0"] },
];

for (const d of ["cases", "rejected", "tmp-candidates", "notes"]) mkdirSync(d, { recursive: true });
let next = Math.max(0, ...readdirSync("cases").map((n) => parseInt(n, 10)).filter(Number.isFinite)) + 1;
let kept = 0;

function reject(dir, slug, why) {
  writeFileSync(join(dir, "reason.txt"), why);
  rmSync(join("rejected", slug), { recursive: true, force: true });
  renameSync(dir, join("rejected", slug));
}

for (const c of candidates) {
  const dir = join("tmp-candidates", c.slug);
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  process.stdout.write(`Testing ${c.slug} ... `);

  if (c.stage1) {
    writePkg(dir, c.stage1.deps, c.stage1.dev);
    npm(["install", "--package-lock-only", ...BASE, `--before=${c.stage1.before}`], dir);
  }
  writePkg(dir, c.deps, c.dev);

  const r = npm(["install", "--dry-run", ...BASE, `--before=${BEFORE}`], dir);
  writeFileSync(join(dir, "error.txt"), r.out);

  if (r.status === 0) { console.log("no conflict (rejected)"); reject(dir, c.slug, "no conflict"); continue; }
  if (!r.out.includes("ERESOLVE")) {
    const line = r.out.split("\n").find((l) => l.startsWith("npm error code")) || "unknown error";
    console.log("other error: " + line); reject(dir, c.slug, line); continue;
  }

  let fixOk = false;
  if (c.fix.length) {
    const f = npm(["install", "--dry-run", ...BASE, `--before=${BEFORE}`, ...c.fix], dir);
    fixOk = f.status === 0;
  }
  const name = `${String(next++).padStart(3, "0")}-${c.slug}`;
  writeFileSync(join(dir, "case.json"), JSON.stringify({
    id: name.slice(0, 3), title: c.title, type: c.type, before: BEFORE,
    knownFix: c.fix.join(" "), fixVerified: fixOk,
    source: "assistant-suggested combination, verified on this machine",
  }, null, 2));
  renameSync(dir, join("cases", name));
  appendFileSync("notes/cases.md",
    `${name}   fails: YES   fix verified: ${fixOk ? "YES" : "NO"}   known fix: ${c.fix.join(" ") || "none found"}   type: ${c.type}   source: assistant-suggested\n`);
  console.log(`REPRODUCES, fix verified: ${fixOk ? "YES" : "NO"}`);
  kept++;
}
rmSync("tmp-candidates", { recursive: true, force: true });
console.log(`\nDone. Added ${kept} new cases. Total cases now: ${readdirSync("cases").length}`);
