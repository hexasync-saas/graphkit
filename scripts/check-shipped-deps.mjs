#!/usr/bin/env node
/**
 * Scans the dependencies a consumer installs with the graphkit packages, and nothing else.
 *
 *   node scripts/check-shipped-deps.mjs [--tarballs <dir>] [--closure-only] [--trivy-version 0.70.0] [--root <dir>]
 *
 * The repository-wide Trivy job reads `yarn.lock`, which mixes build tooling with what ships.
 * This check starts from the PACKED manifests (the `dependencies`, `peerDependencies` and
 * `optionalDependencies` a consumer's package manager reads), walks the installed
 * `node_modules` tree from each workspace to collect the full transitive closure with the
 * versions actually installed, writes that closure as an npm lockfile in a temporary directory
 * and runs Trivy over it. It fails on:
 *   - a required dependency that is not installed (the closure would be incomplete);
 *   - an actionable (fixed) HIGH or CRITICAL advisory against a package in the closure;
 *   - a closure entry that Trivy did not report reading (a scan that skipped a package).
 *
 * It refuses (non-zero) when Trivy is missing or, with `--trivy-version`, is another version.
 * `--closure-only` prints the closure and skips Trivy, for machines without Trivy.
 *
 * `--tarballs <dir>` reads `payloads.json` and the tarballs written by
 * `check-package-payloads.mjs --out <dir>`; without it the workspaces are packed into a
 * temporary directory.
 */
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';
import {
  extractTarball,
  isEntryPoint,
  option,
  packWorkspace,
  publishableWorkspaces,
  readJson,
  repoRoot,
  run,
} from './lib/workspaces.mjs';

const ACTIONABLE = new Set(['HIGH', 'CRITICAL']);

/** Directory of `name` as Node resolves it from `fromDir`, or `undefined`. */
export function resolvePackageDir(fromDir, name) {
  let dir = fromDir;
  for (;;) {
    const candidate = join(dir, 'node_modules', name, 'package.json');
    if (existsSync(candidate)) return realpathSync(dirname(candidate));
    const parent = dirname(dir);
    if (parent === dir) return undefined;
    dir = parent;
  }
}

/**
 * The installed transitive closure of the given roots.
 * @param {{ manifest: Record<string, any>, fromDir: string }[]} roots Packed manifests and the directory they install from.
 * @param {Set<string>} firstParty Names packed by this repository; they are expanded through their packed manifest, not scanned.
 * @returns {{ packages: Map<string, { name: string, version: string, dir: string }>, missing: string[], skipped: string[] }}
 */
export function dependencyClosure(roots, firstParty) {
  const packages = new Map();
  const missing = [];
  const skipped = [];
  const queue = [];
  const enqueue = (manifest, fromDir, requiredBy) => {
    const optionalPeers = manifest.peerDependenciesMeta ?? {};
    const edges = [
      ...Object.keys(manifest.dependencies ?? {}).map((name) => [name, true]),
      ...Object.keys(manifest.optionalDependencies ?? {}).map((name) => [name, false]),
      ...Object.keys(manifest.peerDependencies ?? {}).map((name) => [name, optionalPeers[name]?.optional !== true]),
    ];
    for (const [name, required] of edges) {
      if (firstParty.has(name)) continue;
      const dir = resolvePackageDir(fromDir, name);
      if (dir === undefined) {
        (required ? missing : skipped).push(`${name} (required by ${requiredBy})`);
        continue;
      }
      queue.push(dir);
    }
  };
  for (const { manifest, fromDir } of roots) enqueue(manifest, fromDir, manifest.name);
  while (queue.length) {
    const dir = queue.shift();
    if (packages.has(dir)) continue;
    const manifest = readJson(join(dir, 'package.json'));
    packages.set(dir, { name: manifest.name, version: manifest.version, dir });
    enqueue(manifest, dir, `${manifest.name}@${manifest.version}`);
  }
  return { packages, missing, skipped };
}

/** An npm v3 lockfile that lists exactly the closure, every entry a production dependency. */
export function synthesizeLockfile(closure, root) {
  const entries = {};
  const direct = {};
  const used = new Set();
  for (const { name, version, dir } of [...closure.values()].sort((a, b) => a.dir.localeCompare(b.dir))) {
    let key = relative(root, dir).split('\\').join('/');
    if (!key.startsWith('node_modules/')) key = `node_modules/${key}`;
    if (!key.endsWith(`node_modules/${name}`)) key = `node_modules/.closure/${used.size}/node_modules/${name}`;
    used.add(key);
    entries[key] = { version };
    if (key === `node_modules/${name}`) direct[name] = version;
  }
  return {
    name: 'graphkit-shipped-closure',
    version: '0.0.0',
    lockfileVersion: 3,
    requires: true,
    packages: { '': { name: 'graphkit-shipped-closure', version: '0.0.0', dependencies: direct }, ...entries },
  };
}

/**
 * Decides the gate from a Trivy JSON report.
 * @returns {{ findings: string[], unread: string[] }}
 */
export function evaluateTrivyReport(report, closure) {
  const read = new Set();
  const findings = [];
  for (const result of report.Results ?? []) {
    for (const pkg of result.Packages ?? []) read.add(`${pkg.Name}@${pkg.Version}`);
    for (const vuln of result.Vulnerabilities ?? []) {
      if (ACTIONABLE.has(vuln.Severity) && vuln.FixedVersion) {
        findings.push(`${vuln.PkgName}@${vuln.InstalledVersion}: ${vuln.VulnerabilityID} ${vuln.Severity}, fixed in ${vuln.FixedVersion}`);
      }
    }
  }
  const unread = [...new Set([...closure.values()].map(({ name, version }) => `${name}@${version}`))].filter((id) => !read.has(id));
  return { findings, unread };
}

function trivyBinary(expectedVersion) {
  const bin = process.env.TRIVY_BIN || 'trivy';
  let probe;
  try {
    probe = run(bin, ['--version']);
  } catch {
    probe = { status: -1 };
  }
  if (probe.status !== 0) throw new Error(`Trivy is not runnable as '${bin}'. Install it or set TRIVY_BIN; --closure-only skips the scan.`);
  const found = /Version:\s*v?(\S+)/.exec(probe.stdout)?.[1];
  if (expectedVersion && found !== expectedVersion.replace(/^v/, '')) {
    throw new Error(`Trivy ${found} is installed; this check is pinned to ${expectedVersion}.`);
  }
  return bin;
}

/** Packed manifests, from `--tarballs` or by packing now. */
function packedRoots(root, tarballDir) {
  const workspaces = publishableWorkspaces(root);
  const scratch = mkdtempSync(join(tmpdir(), 'graphkit-shipped-'));
  try {
    const byName = new Map();
    if (tarballDir) {
      for (const { name, file } of readJson(join(tarballDir, 'payloads.json'))) byName.set(name, join(tarballDir, file));
    }
    return workspaces.map((workspace) => {
      const tarball = byName.get(workspace.name) ?? packWorkspace(root, workspace, scratch);
      const dir = extractTarball(tarball);
      try {
        return { manifest: readJson(join(dir, 'package', 'package.json')), fromDir: workspace.dir };
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    });
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
}

export function checkShippedDeps({ root = repoRoot, tarballs, closureOnly = false, trivyVersion } = {}) {
  const bin = closureOnly ? undefined : trivyBinary(trivyVersion);
  const roots = packedRoots(root, tarballs && resolve(tarballs));
  const firstParty = new Set(roots.map(({ manifest }) => manifest.name));
  const { packages, missing, skipped } = dependencyClosure(roots, firstParty);

  console.log(`[shipped-deps] ${roots.length} packed package(s): ${roots.map(({ manifest }) => `${manifest.name}@${manifest.version}`).join(', ')}`);
  console.log(`[shipped-deps] closure: ${packages.size} third-party package(s)`);
  for (const { name, version } of [...packages.values()].sort((a, b) => a.name.localeCompare(b.name))) console.log(`  ${name}@${version}`);
  for (const entry of skipped) console.log(`[shipped-deps] optional and not installed, not scanned: ${entry}`);
  if (missing.length) {
    for (const entry of missing) console.error(`::error::required dependency not installed: ${entry}`);
    return false;
  }
  if (closureOnly) {
    console.log('[shipped-deps] --closure-only: Trivy not run.');
    return true;
  }

  const work = mkdtempSync(join(tmpdir(), 'graphkit-shipped-scan-'));
  const scanDir = join(work, 'closure');
  try {
    mkdirSync(scanDir);
    writeFileSync(join(scanDir, 'package-lock.json'), `${JSON.stringify(synthesizeLockfile(packages, root), null, 2)}\n`);
    const reportFile = join(work, 'report.json');
    const scan = run(bin, ['fs', '--scanners', 'vuln', '--list-all-pkgs', '--format', 'json', '--output', reportFile, '--exit-code', '0', '--quiet', scanDir]);
    if (scan.status !== 0 || !existsSync(reportFile)) throw new Error(`Trivy failed (exit ${scan.status}):\n${scan.stdout}${scan.stderr}`);
    const { findings, unread } = evaluateTrivyReport(JSON.parse(readFileSync(reportFile, 'utf8')), packages);
    for (const id of unread) console.error(`::error::Trivy did not read ${id}; the scan would pass without looking at it.`);
    for (const finding of findings) console.error(`::error::${finding}`);
    if (!unread.length && !findings.length) console.log(`[shipped-deps] Trivy read all ${packages.size} package(s); no actionable HIGH or CRITICAL advisory.`);
    return !unread.length && !findings.length;
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

if (isEntryPoint(import.meta.url)) {
  try {
    const argv = process.argv;
    const ok = checkShippedDeps({
      root: option(argv, '--root', repoRoot),
      tarballs: option(argv, '--tarballs'),
      closureOnly: argv.includes('--closure-only'),
      trivyVersion: option(argv, '--trivy-version'),
    });
    if (!ok) process.exitCode = 1;
  } catch (error) {
    console.error(`::error::${error.message}`);
    process.exitCode = 1;
  }
}
