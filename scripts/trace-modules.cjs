// Diagnostic: counts calls into the `tar` and `minimatch` libraries while FlowFix runs.
// Usage: NODE_OPTIONS="--require $PWD/scripts/trace-modules.cjs" node dist/cli.js fix --path <dir>
const Module = require("node:module");
const original = Module.prototype.require;
const counts = {};
const watch = {
  tar: ["x", "extract", "t", "list", "Parser", "Unpack", "UnpackSync"],
  minimatch: ["minimatch", "Minimatch"],
};

function count(label) {
  counts[label] = (counts[label] || 0) + 1;
}

function watched(id, mod) {
  return new Proxy(mod, {
    get(target, prop, receiver) {
      const value = Reflect.get(target, prop, receiver);
      if (typeof value !== "function" || !watch[id].includes(String(prop))) return value;
      return new Proxy(value, {
        apply(fn, thisArg, args) {
          count(`${id}.${String(prop)}`);
          return Reflect.apply(fn, thisArg, args);
        },
        construct(fn, args, newTarget) {
          count(`${id}.${String(prop)}`);
          return Reflect.construct(fn, args, newTarget);
        },
      });
    },
  });
}

Module.prototype.require = function (id) {
  const loaded = original.apply(this, arguments);
  if (id === "tar" || id === "minimatch") {
    count(`${id}:required`);
    return watched(id, loaded);
  }
  return loaded;
};

process.on("exit", () => console.error("TRACE " + JSON.stringify(counts)));
