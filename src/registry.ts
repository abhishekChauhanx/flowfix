import pacote from "pacote";
import semver from "semver";

export type VersionInfo = {
  version: string;
  peerDependencies: Record<string, string>;
  optionalPeers: string[]; // names of peers marked optional
  deprecated: boolean;
};

export type RegistryOptions = {
  before?: Date;              // only versions published before this date (repeatable tests)
  includeDeprecated?: boolean;
};

// Turns a raw registry document into a clean list, newest version first.
// Pure function: no network, easy to test.
export function toVersionInfos(doc: any, opts: RegistryOptions = {}): VersionInfo[] {
  const out: VersionInfo[] = [];
  const cutoff = opts.before ? opts.before.getTime() : undefined;

  for (const [version, meta] of Object.entries<any>(doc?.versions ?? {})) {
    if (!semver.valid(version) || semver.prerelease(version)) continue;
    const deprecated = Boolean(meta?.deprecated);
    if (deprecated && !opts.includeDeprecated) continue;
    if (cutoff !== undefined) {
      const published = doc?.time?.[version];
      if (!published || new Date(published).getTime() > cutoff) continue;
    }
    const peerMeta = meta?.peerDependenciesMeta ?? {};
    out.push({
      version,
      peerDependencies: { ...(meta?.peerDependencies ?? {}) },
      optionalPeers: Object.keys(peerMeta).filter((k) => peerMeta[k]?.optional),
      deprecated,
    });
  }
  return out.sort((a, b) => semver.rcompare(a.version, b.version));
}

const memo = new Map<string, Promise<any>>();

// Fetches every published version of a package with its peer requirements.
export async function getVersions(name: string, opts: RegistryOptions = {}): Promise<VersionInfo[]> {
  const full = opts.before !== undefined; // publish dates are only in the full document
  const key = `${name}|${full}`;
  let doc = memo.get(key);
  if (!doc) {
    const fresh: Promise<any> = pacote.packument(name, { fullMetadata: full }).catch((e: unknown) => {
      memo.delete(key);
      throw e;
    });
    memo.set(key, fresh);
    doc = fresh;
  }
  return toVersionInfos(await doc, opts);
}
