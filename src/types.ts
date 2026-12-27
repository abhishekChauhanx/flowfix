// One proposed change to one package.
export type Change = {
  name: string;
  from: string | null; // what package.json has now (null = package is new)
  to: string;          // what we propose
  direct: boolean;     // true if the user wrote this package in their package.json
  deprecated?: boolean; // the maintainers marked this version deprecated
};

// A fix is a set of changes that together should make the install work.
export type Fix = { changes: Change[] };

// A package and the version found in the tree.
export type PackageRef = { name: string; version: string };

// What the ERESOLVE error tells us.
export type Conflict = {
  code: "ERESOLVE";
  needer?: PackageRef;                                   // the package that has the requirement
  needed?: { name: string; spec: string; type: string }; // what it requires, e.g. react ^18.0.0 (peer)
  current?: PackageRef;                                  // what is already in the tree
  currentNeeder?: PackageRef;                            // who asked for the version in the tree
  fields: string[];                                      // raw field names, for debugging
};

export type DetectResult =
  | { status: "ok" }
  | { status: "conflict"; conflict: Conflict }
  | { status: "blocked"; code: string; package?: string; message: string }
  | { status: "error"; message: string };

// The parsed contents of a package.json.
export type Manifest = Record<string, any>;
