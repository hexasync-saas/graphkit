#!/usr/bin/env node
/**
 * Packs every publishable workspace once and checks the packed bytes, not the source tree.
 *
 *   node scripts/check-package-payloads.mjs [--out <dir>] [--version <v>] [--no-lint] [--root <dir>]
 *
 * For each tarball it checks:
 *   - LICENSE and README.md are present and not empty, and the LICENSE text is the same in
 *     every package (AD-5);
 *   - `homepage` (and `author.url` when present) point to https://www.beehexa.com/; `repository` and `bugs` are omitted,
 *     `license` is the same in every package, and `publishConfig` is `{ access: public,
 *     provenance: false }` (AD-5);
 *   - every `main`, `types`, `module` and `exports` target exists in the tarball;
 *   - every literal `files` entry (a file or a folder, such as `docs` or `MIGRATION.md`) is in the
 *     tarball: npm silently skips a missing entry, and the package README points readers to them;
 *   - no dependency range still uses `workspace:`, `portal:`, `link:` or `file:`, and a range on
 *     a sibling package names the version packed beside it;
 *   - no dependency section names `@vue-flow/*`, `@xyflow/*` or `elkjs`: graphkit draws, routes and
 *     lays out on its own, so no shipped package may pull those engines back in (AD-3);
 *   - the clean-manifest plugin removed `scripts` and `devDependencies`;
 *   - with `--version`, the packed version is the release version;
 *   - `publint` (no `--strict`: the manifests carry no `repository` by design) and
 *     `attw --profile esm-only` pass on the tarball itself (skipped with `--no-lint`).
 *
 * A LICENSE that still carries the DRAFT banner is reported as a warning here. The publish
 * step (`publish-verified-tarballs.mjs`) refuses it, so a dry run can still verify.
 *
 * With `--out`, the tarballs stay in that directory beside `payloads.json` (name, version,
 * file, integrity, in release order). That directory is what the release publishes.
 */
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join, resolve } from 'node:path';
import {
  DEPENDENCY_SECTIONS,
  DRAFT_LICENCE,
  extractTarball,
  integrity,
  isEntryPoint,
  listFiles,
  option,
  packWorkspace,
  publishableWorkspaces,
  readJson,
  repoRoot,
  run,
} from './lib/workspaces.mjs';

const BEEHEXA = /^https:\/\/www\.beehexa\.com\//;
/** AD-3: graph engines no packed manifest may depend on, in any dependency section. */
export const FORBIDDEN_DEPENDENCIES = [/^@vue-flow\//, /^@xyflow\//, /^elkjs$/];

/** Every string leaf of `main`, `types`, `module` and `exports` that is a relative path. */
export function entryTargets(manifest) {
  const targets = new Set();
  const collect = (value) => {
    if (typeof value === 'string') {
      if (value.startsWith('./')) targets.add(value);
    } else if (value && typeof value === 'object') Object.values(value).forEach(collect);
  };
  for (const field of ['main', 'types', 'typings', 'module']) {
    if (typeof manifest[field] === 'string') targets.add(manifest[field].startsWith('./') ? manifest[field] : `./${manifest[field]}`);
  }
  collect(manifest.exports);
  return [...targets];
}

/** The `files` entries without glob characters, normalized to tarball-relative paths. */
export function literalFileEntries(manifest) {
  if (!Array.isArray(manifest.files)) return [];
  return manifest.files
    .filter((entry) => typeof entry === 'string' && !/[*?[\]{}!]/.test(entry))
    .map((entry) => entry.replace(/^\.\//, '').replace(/\/+$/, ''))
    .filter(Boolean);
}

/** Export subpaths that point at a stylesheet; attw cannot type-check them. */
export function stylesheetEntrypoints(manifest) {
  if (!manifest.exports || typeof manifest.exports !== 'object') return [];
  return Object.entries(manifest.exports)
    .filter(([, target]) => typeof target === 'string' && target.endsWith('.css'))
    .map(([subpath]) => subpath);
}

/**
 * Checks one unpacked package against its packed siblings.
 * @param {string} packageDir The `package/` directory of an extracted tarball.
 * @param {{ siblings: Map<string, string>, version?: string }} context Sibling name → packed version.
 * @returns {{ problems: string[], warnings: string[], manifest: Record<string, any>, licence: string }}
 */
export function inspectPackage(packageDir, { siblings, version }) {
  const problems = [];
  const warnings = [];
  const manifest = readJson(join(packageDir, 'package.json'));
  const files = new Set(listFiles(packageDir));

  let licence = '';
  for (const file of ['LICENSE', 'README.md']) {
    if (!files.has(file) || statSync(join(packageDir, file)).size === 0) problems.push(`${file} is missing or empty.`);
  }
  if (files.has('LICENSE')) {
    licence = readFileSync(join(packageDir, 'LICENSE'), 'utf8');
    if (DRAFT_LICENCE.test(licence)) warnings.push('LICENSE still carries the DRAFT banner; publishing refuses it until the owner approves the text.');
  }

  const urls = {
    homepage: manifest.homepage,
    'bugs.url': manifest.bugs?.url,
    'author.url': manifest.author?.url,
    'repository.url': manifest.repository?.url,
  };
  for (const [field, url] of Object.entries(urls)) {
    // Owner rule 2026-12-15: the npm page shows one Homepage link, www.beehexa.com. `homepage` is required;
    // the other URL fields are omitted (npm then shows no repository link), and any that is present must also be beehexa.com.
    if (field !== 'homepage' && url === undefined) continue;
    if (typeof url !== 'string' || !BEEHEXA.test(url)) problems.push(`${field} is '${url}', expected a https://www.beehexa.com/ URL.`);
  }
  if (manifest.repository !== undefined || manifest.bugs !== undefined) problems.push('repository and bugs must be omitted: the npm page shows only the www.beehexa.com Homepage link.');
  if (manifest.publishConfig?.provenance !== false) problems.push('publishConfig.provenance must be false.');
  if (manifest.publishConfig?.access !== 'public') problems.push("publishConfig.access must be 'public'.");
  if (version !== undefined && manifest.version !== version) problems.push(`version is ${manifest.version}, the release is ${version}.`);
  if (manifest.scripts) problems.push('the packed manifest still has "scripts" (the clean-manifest plugin did not run).');
  if (manifest.devDependencies) problems.push('the packed manifest still has "devDependencies" (the clean-manifest plugin did not run).');

  for (const target of entryTargets(manifest)) {
    const path = target.slice(2);
    if (path.includes('*')) {
      const pattern = new RegExp(`^${path.split('*').map((part) => part.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('.+')}$`);
      if (![...files].some((file) => pattern.test(file))) problems.push(`exports pattern ${target} matches no file.`);
    } else if (!files.has(path)) problems.push(`${target} is declared but not in the tarball.`);
  }

  for (const entry of literalFileEntries(manifest)) {
    if (!files.has(entry) && ![...files].some((file) => file.startsWith(`${entry}/`))) problems.push(`files entry ${entry} is not in the tarball.`);
  }

  for (const section of DEPENDENCY_SECTIONS) {
    for (const [name, spec] of Object.entries(manifest[section] ?? {})) {
      if (FORBIDDEN_DEPENDENCIES.some((pattern) => pattern.test(name))) problems.push(`${section}.${name} is a forbidden dependency (AD-3: no @vue-flow/*, @xyflow/* or elkjs).`);
      if (/^(workspace|portal|link|file):/.test(spec)) problems.push(`${section}.${name} = "${spec}" cannot be installed from the registry.`);
      else if (siblings.has(name) && spec.replace(/^[\^~=]/, '') !== siblings.get(name)) {
        problems.push(`${section}.${name} = "${spec}" does not name the packed ${name}@${siblings.get(name)}.`);
      }
    }
  }
  return { problems, warnings, manifest, licence };
}

function lint(tarball, manifest) {
  const problems = [];
  const publint = run('yarn', ['run', '-T', 'publint', 'run', tarball], { cwd: repoRoot });
  if (publint.status !== 0) problems.push(`publint failed:\n${publint.stdout}${publint.stderr}`);
  const exclude = stylesheetEntrypoints(manifest);
  const attwArgs = ['run', '-T', 'attw', tarball, '--profile', 'esm-only', '--format', 'table-flipped'];
  if (exclude.length) attwArgs.push('--exclude-entrypoints', ...exclude);
  const attw = run('yarn', attwArgs, { cwd: repoRoot });
  if (attw.status !== 0) problems.push(`attw failed:\n${attw.stdout}${attw.stderr}`);
  return problems;
}

/**
 * @returns {{ ok: boolean, payloads: { name: string, version: string, file: string, integrity: string }[] }}
 */
export function checkPackagePayloads({ root = repoRoot, out, version, lintTarballs = true } = {}) {
  const workspaces = publishableWorkspaces(root);
  const outDir = out ? resolve(out) : mkdtempSync(join(tmpdir(), 'graphkit-payloads-'));
  const packed = workspaces.map((workspace) => ({ workspace, tarball: packWorkspace(root, workspace, outDir) }));
  const unpacked = packed.map(({ workspace, tarball }) => ({ workspace, tarball, dir: extractTarball(tarball) }));
  const siblings = new Map(unpacked.map(({ workspace, dir }) => [workspace.name, readJson(join(dir, 'package', 'package.json')).version]));

  let ok = true;
  const payloads = [];
  const licences = new Map();
  const licenceFields = new Map();
  try {
    for (const { workspace, tarball, dir } of unpacked) {
      const { problems, warnings, manifest, licence } = inspectPackage(join(dir, 'package'), { siblings, version });
      if (lintTarballs) problems.push(...lint(tarball, manifest));
      licences.set(workspace.name, licence);
      licenceFields.set(workspace.name, manifest.license);
      for (const warning of warnings) console.log(`::warning::${workspace.name}: ${warning}`);
      if (problems.length) {
        ok = false;
        console.error(`::error::${basename(tarball)}: ${problems.length} problem(s)`);
        for (const problem of problems) console.error(`  - ${problem}`);
      } else {
        console.log(`ok  ${basename(tarball)}  (${listFiles(join(dir, 'package')).length} files)`);
      }
      payloads.push({ name: workspace.name, version: manifest.version, file: basename(tarball), integrity: integrity(tarball) });
    }
    if (new Set(licences.values()).size > 1) {
      ok = false;
      console.error(`::error::The LICENSE text differs between ${[...licences.keys()].join(', ')}; AD-5 requires one licence.`);
    }
    if (new Set(licenceFields.values()).size > 1) {
      ok = false;
      console.error(`::error::The "license" field differs between packages: ${JSON.stringify(Object.fromEntries(licenceFields))}.`);
    }
  } finally {
    for (const { dir } of unpacked) rmSync(dir, { recursive: true, force: true });
    if (!out) rmSync(outDir, { recursive: true, force: true });
  }
  if (out) writeFileSync(join(outDir, 'payloads.json'), `${JSON.stringify(payloads, null, 2)}\n`);
  return { ok, payloads };
}

if (isEntryPoint(import.meta.url)) {
  try {
    const argv = process.argv;
    const out = option(argv, '--out');
    const { ok, payloads } = checkPackagePayloads({
      root: option(argv, '--root', repoRoot),
      out,
      version: option(argv, '--version'),
      lintTarballs: !argv.includes('--no-lint'),
    });
    if (out && existsSync(join(resolve(out), 'payloads.json'))) console.log(`Wrote ${payloads.length} tarball(s) and payloads.json to ${resolve(out)}`);
    if (!ok) process.exitCode = 1;
  } catch (error) {
    console.error(`::error::${error.message}`);
    process.exitCode = 1;
  }
}
