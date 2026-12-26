export type CrashHooks = {
  on: (event: "uncaughtException" | "unhandledRejection", handler: (err: unknown) => void) => void;
  exit: (code: number) => void;
  write: (text: string) => void;
  debug: boolean;
};

const MAX_LINE = 300;

// One short, readable message. The full stack only when the user asks for it.
export function describeCrash(err: unknown, debug: boolean): string {
  const raw = err instanceof Error ? err.message : String(err);
  const first = raw.split("\n")[0].trim();
  const shown = first.length > MAX_LINE ? first.slice(0, MAX_LINE) + "..." : first;
  let text = `flowfix: unexpected error: ${shown || "unknown error"}\n`;
  if (debug && err instanceof Error && err.stack) text += err.stack + "\n";
  else text += "Run again with FLOWFIX_DEBUG=1 for technical details.\n";
  return text;
}

// Catches errors that escape our own code, including ones thrown inside dependencies.
export function installCrashHandlers(hooks: CrashHooks): (err: unknown) => void {
  let handled = false;
  const handle = (err: unknown) => {
    if (handled) return; // a second error while exiting must not print again
    handled = true;
    hooks.write(describeCrash(err, hooks.debug));
    hooks.exit(3);
  };
  hooks.on("uncaughtException", handle);
  hooks.on("unhandledRejection", handle);
  return handle;
}
