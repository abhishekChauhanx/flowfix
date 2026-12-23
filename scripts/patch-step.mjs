import { readFileSync, writeFileSync } from "node:fs";

function patch(file, pairs) {
  let s = readFileSync(file, "utf8");
  for (const [oldText, newText] of pairs) {
    const count = s.split(oldText).length - 1;
    if (count !== 1) {
      console.error(`${file}: expected exactly 1 match, found ${count} for: ${oldText.slice(0, 70)}`);
      process.exit(1);
    }
    s = s.replace(oldText, () => newText);
  }
  writeFileSync(file, s);
  console.log("patched", file);
}

patch("src/candidates.ts", [[
String.raw`    if (range !== undefined && !semver.satisfies(current.version, range, { includePrerelease: true })) continue;
`,
String.raw`    if (range === undefined) {
      if (semver.lt(v.version, needer.version)) continue; // older than the version that has the requirement
    } else if (!semver.satisfies(current.version, range, { includePrerelease: true })) {
      continue;
    }
`]]);

patch("src/solve.ts", [
[
String.raw`  | { status: "unsolved"; conflict: Conflict; detections: number; manifest: Manifest }`,
String.raw`  | { status: "unsolved"; conflict: Conflict; detections: number; manifest: Manifest; errors: string[] }`,
],
[
String.raw`  let detections = 1;`,
String.raw`  let detections = 1;
  const errors = new Set<string>();`,
],
[
String.raw`    else if (result.status === "conflict") await expand(next.changes, changed, result.conflict);`,
String.raw`    else if (result.status === "conflict") await expand(next.changes, changed, result.conflict);
    else if (result.status === "error") errors.add(result.message.split("\n")[0]);`,
],
[
String.raw`    : { status: "unsolved", conflict: first.conflict, detections, manifest };`,
String.raw`    : { status: "unsolved", conflict: first.conflict, detections, manifest, errors: [...errors].slice(0, 3) };`,
],
]);

patch("src/cli.ts", [[
String.raw`    return 1;
  }

  const recommended =`,
String.raw`    for (const e of result.errors) console.log("Note: npm could not finish checking one option: " + e);
    return 1;
  }

  const recommended =`,
]]);
