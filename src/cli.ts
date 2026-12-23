#!/usr/bin/env node
import { VERSION } from "./index.js";

const args = process.argv.slice(2);
if (args.includes("--version") || args.includes("-v")) {
  console.log(VERSION);
} else {
  console.log(`peerfix ${VERSION}\n\nUsage: peerfix fix\n\n(not implemented yet)`);
}
