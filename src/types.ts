// One proposed change to one package.
export type Change = {
  name: string;
  from: string | null; // what package.json has now (null = package is new)
  to: string;          // what we propose
  direct: boolean;     // true if the user wrote this package in their package.json
};

// A fix is a set of changes that together should make the install work.
export type Fix = { changes: Change[] };
