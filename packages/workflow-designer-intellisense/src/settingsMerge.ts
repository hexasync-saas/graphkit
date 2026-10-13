/**
 * The editor-settings merge primitives, shared by both HexaSync extensions.
 *
 * ⛔ MOVED, NOT COPIED — from the repository-root extension's `src/lib/associations.ts` and
 * `src/lib/markers.ts`, docstrings intact. Every function below encodes a defect found in
 * production and invisible to both test suites: the ownership-prefix sweep that makes a re-run
 * converge, the `**\/`-prefixed glob form that matches a `file://` URI as well as an absolute path,
 * and the stale-language-association report that NAMES rather than deletes. A second copy would
 * diverge silently and both copies would stay green, so the sibling re-exports these rather than
 * keeping its own.
 *
 * Pure string and `Record` work: no `vscode`, no Node builtin, no filesystem. It runs unchanged in
 * a browser extension host, which is what `scripts/check-web-bundle.mjs` scans this package for.
 */

/**
 * A glob that matches however the server presents the path.
 *
 * `yaml.schemas` globs are matched by picomatch, and a leading `/` ANCHORS at the filesystem root.
 * Verified against picomatch: `/**\/partials/**\/*.yaml` matches a file's absolute path but NOT its
 * `file://` URI, so whether an association worked depended on which form the server happened to hand
 * the matcher. The globstar-prefixed form matches both, so it is the only form emitted.
 *
 * Shared with `scopeGlob`, which had the same defect in a worse form: a root-scoped pattern anchored
 * as `/templates/...` could never match a workspace at `/config/workspaces/templates/...` in either
 * form, so no HexaSync schema was associated at all and another extension's schema filled the vacuum.
 */
export function webSafeGlob(pattern: string): string {
  const tail = pattern.replace(/^\/+/, '');
  return tail.startsWith('**/') ? tail : `**/${tail}`;
}

/** Prefixes a root-relative pattern with the root, producing a workspace-relative glob. */
export function scopeGlob(rootPath: string, pattern: string): string {
  const tail = pattern.replace(/^\/+/, '');
  // `**/` PREFIX, never a leading `/`.
  //
  // `yaml.schemas` globs are matched by picomatch against the document's full path — and a pattern
  // beginning with `/` anchors at the FILESYSTEM root. So `/templates/001-projects/saomai/**/*.yaml`
  // was compared against `/config/workspaces/templates/001-projects/saomai/...` and never matched
  // anything. Verified against the real matcher: the leading-slash form matches neither the absolute
  // path nor the `file://` URI, and the `**/` form matches both.
  //
  // The consequence was worse than "no descriptions": with no HexaSync schema associated, whichever
  // other extension claims YAML files fills the vacuum, so hovering a HexaSync step showed
  // KUBERNETES documentation. Reported from a real session, on a real file.
  //
  // A `**/` prefix loses the anchoring to the workspace folder — a path elsewhere on disk ending in
  // the same segments would also match. That is the standard trade for `yaml.schemas` and it is worth
  // it: the alternative anchors nothing at all.
  if (rootPath === '') return tail.startsWith('**/') ? tail : `**/${tail}`;
  return `**/${rootPath}/${tail}`;
}

/**
 * Merges HexaSync associations into whatever `yaml.schemas` already contains.
 *
 * Ownership is decided by the schema path: anything under the canonical install
 * subpath is ours to manage, everything else is the developer's and is preserved
 * untouched (AC 9). Removing our stale entries as well as adding current ones is
 * what makes a re-run after a renamed or retired schema converge rather than
 * accumulate — `reports.json` is exactly that case.
 *
 * Pure: returns the new value. Writing it is the adapter's job, and it writes
 * through the editor's configuration API so a developer's comments and formatting
 * survive (a whole-file re-serialise would destroy both).
 */
export function mergeSchemaSettings(
  existing: Readonly<Record<string, unknown>> | undefined,
  installedSubpath: string,
  ours: Readonly<Record<string, string[]>>,
): Record<string, unknown> {
  const merged: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(existing ?? {})) {
    // Drop only our own entries; a stale one must not survive a re-run.
    if (isOwnedPath(key, installedSubpath)) continue;
    merged[key] = value;
  }
  for (const [key, globs] of Object.entries(ours)) {
    merged[key] = [...globs];
  }
  return merged;
}

/**
 * Language entries that LOOK like ours but belong to no current root.
 *
 * Reported, never deleted — and the asymmetry is the whole point. `mergeLanguageAssociations` can
 * only replace a glob it is writing again, so an entry survives whenever the ROOTS change shape: 180
 * per-project entries (`**\/001-projects/catafa/**\/*.yaml`) were found beside 12 root-scoped ones
 * on 2026-08-15, left by an earlier generation whose roots were a level deeper. The docstring below
 * used to promise "a retired root's entry is not left behind", which was true only while the shape
 * held.
 *
 * ⛔ Removing them automatically is the tempting fix and the wrong one. The shape is not proof of
 * ownership: a developer facing the same Helm collision writes exactly this entry by hand, for a
 * folder that is theirs and not ours, and a re-run would silently delete it. So this names them and
 * leaves the decision where it belongs. A redundant entry costs nothing at run time; a deleted
 * deliberate one costs the language of a file, which is the failure this whole mechanism exists to
 * prevent.
 */
export function staleLanguageAssociations(
  existing: Readonly<Record<string, unknown>> | undefined,
  ours: Readonly<Record<string, string>>,
): string[] {
  return Object.entries(existing ?? {})
    .filter(
      ([glob, language]) =>
        language === 'yaml' &&
        glob.startsWith('**/') &&
        (glob.endsWith('/**/*.yaml') || glob.endsWith('/**/*.yml')) &&
        !(glob in ours),
    )
    .map(([glob]) => glob);
}

/**
 * Merge our language assertions into whatever the workspace already declares.
 *
 * Ours win for the globs we own, and everything else is preserved untouched — including a
 * developer's deliberate override for a specific file. An entry for a root that has since been
 * retired or re-shaped is preserved too, and reported by `staleLanguageAssociations` rather than
 * guessed at.
 */
export function mergeLanguageAssociations(
  existing: Readonly<Record<string, unknown>> | undefined,
  ours: Readonly<Record<string, string>>,
): Record<string, unknown> {
  const merged: Record<string, unknown> = { ...(existing ?? {}) };
  for (const [glob, language] of Object.entries(ours)) merged[glob] = language;
  return merged;
}

/**
 * True when an association key is one this extension manages.
 *
 * Matched on the canonical subpath rather than an exact list of filenames, so a
 * schema we retire is still recognised as ours and cleaned up. Tolerates the
 * leading-`./` and absolute-ish spellings a developer may have typed by hand.
 *
 * ⛔ Matched on a SEGMENT BOUNDARY, never a bare string prefix. A bare
 * `startsWith` also claims every sibling whose name merely begins with the
 * subpath — `.beehexa/workflow-designer/intellisense-local/custom.json`, or a
 * hand-made `.beehexa/workflow-designer/intellisense.bak.json` — and
 * `mergeSchemaSettings` DELETES whatever it claims, on every install. This
 * module's stated asymmetry is that deleting a deliberate entry is the costly
 * direction, so ownership requires the path to be the subpath itself or to lie
 * under it.
 */
export function isOwnedPath(key: string, installedSubpath: string): boolean {
  const normalized = key.replace(/\\/g, '/').replace(/^\.\//, '').replace(/^\//, '');
  const subpath = installedSubpath.replace(/^\.\//, '').replace(/^\//, '').replace(/\/+$/, '');
  return normalized === subpath || normalized.startsWith(`${subpath}/`);
}
