import { createHash } from 'node:crypto';
import { builtinModules, createRequire } from 'node:module';
import { mkdir, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { dirname, isAbsolute, join, relative } from 'node:path';
import { build } from 'esbuild';
import { deriveShippedSetFromGraphs } from './shippedSet.mjs';
import { inspectTarArchive } from '../../qa/designer-profile-pipeline/artifacts.mjs';

export const hash = bytes => `sha256:${createHash('sha256').update(bytes).digest('hex')}`;
const json = value => `${JSON.stringify(value, null, 2)}\n`;
const contained = path => typeof path === 'string' && path.length > 0 && !isAbsolute(path) && !path.includes('\\') && !path.split('/').includes('..');
const licenseName = /^(?:licen[cs]e|copying)(?:[._-].*)?$/iu;
const noticeName = /^notice(?:[._-].*)?$/iu;

export async function regularFiles(root) {
  const files = [];
  const visit = async directory => {
    for (const entry of (await readdir(directory, { withFileTypes: true })).sort((a, b) => a.name.localeCompare(b.name))) {
      const path = join(directory, entry.name);
      if (entry.isDirectory()) await visit(path);
      else if (entry.isFile()) files.push(relative(root, path).replaceAll('\\', '/'));
      else throw new Error(`Nonregular artifact member: ${path}`);
    }
  };
  await visit(root);
  return files;
}

/** Inspect every emitted JS member, not just the public main; peers remain separately owned. */
export async function derivePackageLicensing(packageRoot) {
  const manifest = JSON.parse(await readFile(join(packageRoot, 'package.json'), 'utf8'));
  const files = await regularFiles(join(packageRoot, 'dist'));
  const entries = files.filter(path => /\.[cm]?js$/u.test(path) && path !== 'application.js').map(path => join(packageRoot, 'dist', path));
  const graphs = [];
  if (entries.length) {
    const result = await build({
      absWorkingDir: packageRoot, entryPoints: entries, outdir: join(packageRoot, '.licensing-output'),
      bundle: true, write: false, metafile: true, platform: 'node', format: 'esm',
      tsconfigRaw: { compilerOptions: {} }, external: ['vscode', ...builtinModules.flatMap(name => [name, `node:${name}`])],
      loader: { '.css': 'empty' }, logLevel: 'silent',
    });
    graphs.push({ role: 'installed-runtime', metafile: result.metafile });
  }
  if (files.includes('application.js')) {
    graphs.push(JSON.parse(await readFile(join(packageRoot, 'evidence/application-ownership.json'), 'utf8')));
  }
  const dynamicDependencies = [];
  // Runtime resolution is not a static import. Its owning package and actual dependency are authoritative.
  const core = join(dirname(packageRoot), 'workflow-designer-core');
  const coreManifest = JSON.parse(await readFile(join(core, 'package.json'), 'utf8'));
  if (manifest.name === coreManifest.name || graphs.some(graph => Object.keys(graph.metafile.inputs).some(path => path.includes('workflow-designer-core/dist/')))) {
    const require = createRequire(join(core, 'package.json'));
    const dir = dirname(require.resolve('jsonata/package.json'));
    const runtime = JSON.parse(await readFile(join(dir, 'package.json'), 'utf8'));
    dynamicDependencies.push({ name: runtime.name, version: runtime.version, dir, entry: 'Core-owned Node evaluation worker', files: [relative(dir, require.resolve('jsonata'))] });
  }
  return deriveShippedSetFromGraphs(graphs, { workingDirectory: packageRoot, dynamicDependencies });
}

/** SPDX comes from resolved installed metadata; missing/ambiguous fields are fail-closed. */
export async function dependencyNotices(shipped) {
  const entries = [];
  for (const [dir, record] of shipped) {
    if (record.name.startsWith('@beehexa/')) continue;
    const manifest = JSON.parse(await readFile(join(dir, 'package.json'), 'utf8'));
    if (manifest.name !== record.name || manifest.version !== record.version) throw new Error(`${record.name}: installed identity mismatch`);
    const files = (await readdir(dir)).filter(name => licenseName.test(name)).sort();
    if (!files.length) throw new Error(`${record.name}@${record.version}: missing licence text`);
    const licenses = [];
    for (const path of files) {
      const text = await readFile(join(dir, path), 'utf8');
      if (!text.trim()) throw new Error(`${record.name}@${record.version}: empty licence text ${path}`);
      licenses.push({ path, sha256: hash(Buffer.from(text)), text });
    }
    let spdx = typeof manifest.license === 'string' ? manifest.license : manifest.license?.type;
    let election;
    if (record.name === 'dompurify') {
      const apache = licenses.find(item => /Apache License/u.test(item.text) && /Version 2\.0/u.test(item.text));
      if (!apache) throw new Error(`dompurify@${record.version}: Apache-2.0 election lacks its actual full text`);
      spdx = 'Apache-2.0'; election = 'Apache-2.0 elected instead of MPL-2.0';
    }
    if (!spdx && record.name === 'khroma') {
      if (!licenses.some(item => /MIT License/u.test(item.text) && /Permission is hereby granted/u.test(item.text) && /Fabio Spampinato/u.test(item.text))) throw new Error(`khroma@${record.version}: cannot establish actual MIT licence`);
      spdx = 'MIT'; election = 'MIT established from installed licence text; manifest license absent';
    }
    if (!spdx || /^SEE LICEN[CS]E/iu.test(spdx)) throw new Error(`${record.name}@${record.version}: unresolved SPDX expression ${String(spdx)}`);
    if (/\b(?:A?GPL|LGPL|SSPL)(?:-|\b)/iu.test(spdx)) throw new Error(`${record.name}@${record.version}: prohibited licence ${spdx}`);
    const notices = [];
    for (const path of (await readdir(dir)).filter(name => noticeName.test(name)).sort()) {
      const text = await readFile(join(dir, path), 'utf8');
      notices.push({ path, sha256: hash(Buffer.from(text)), text });
    }
    entries.push({ name: record.name, version: record.version, spdx, ...(election ? { election } : {}), licenses, notices });
  }
  const identities = new Map();
  for (const entry of entries) {
    const key = `${entry.name}@${entry.version}`;
    if (identities.has(key) && json(identities.get(key)) !== json(entry)) throw new Error(`${key}: conflicting installed licence texts`);
    identities.set(key, entry);
  }
  return [...identities.values()].sort((a, b) => a.name.localeCompare(b.name) || a.version.localeCompare(b.version));
}

export async function generateLicensing({ artifactRoot, artifact, shipped, sourceRoot }) {
  let packages;
  try { packages = await dependencyNotices(shipped); }
  catch (cause) { throw new Error(`${artifact}: ${cause.message}`, { cause }); }
  const spdxTotals = {};
  for (const entry of packages) spdxTotals[entry.spdx] = (spdxTotals[entry.spdx] ?? 0) + 1;
  const notices = { schemaVersion: 1, artifact, derivation: 'Actual emitted/runtime inputs; versions and verbatim texts from their installed owners', packageCount: packages.length, spdxTotals, prohibitedLicences: [], packages };
  await writeFile(join(artifactRoot, 'THIRD-PARTY-NOTICES'), json(notices));
  await rm(join(artifactRoot, 'SOURCE-AVAILABILITY'), { force: true });
  // Generated assets, not unrelated author source.
  await rm(join(artifactRoot, 'third-party-sources'), { recursive: true, force: true });
  const covered = packages.filter(entry => /\bEPL-2\.0\b/u.test(entry.spdx));
  const sources = [];
  for (const entry of covered) {
    if (entry.name !== 'elkjs') throw new Error(`${artifact}: corresponding source unavailable for ${entry.name}@${entry.version}`);
    const provenance = JSON.parse(await readFile(join(sourceRoot, 'config/elk-source-provenance.json'), 'utf8'));
    if (provenance.version !== entry.version) throw new Error(`${artifact}: ELK corresponding source version mismatch`);
    const archive = await readFile(join(sourceRoot, provenance.archive));
    if (hash(archive) !== provenance.sha256) throw new Error(`${artifact}: corresponding source checksum mismatch`);
    const installed = [...shipped].find(([, item]) => item.name === entry.name && item.version === entry.version);
    for (const file of provenance.distributedFiles) {
      if (hash(await readFile(join(installed[0], file.path))) !== file.sha256) throw new Error(`${artifact}: modified ELK file has no matching preferred source: ${file.path}`);
    }
    await mkdir(join(artifactRoot, 'third-party-sources'), { recursive: true });
    const destination = `third-party-sources/elkjs-${entry.version}.tar.gz`;
    await writeFile(join(artifactRoot, destination), archive);
    sources.push({ ...provenance, archive: destination, coveredOutputs: [...installed[1].bundles].sort(), coveredFiles: [...installed[1].inputs].sort(), modifications: 'No distributor changes to upstream covered code. esbuild bundling/minification only; upstream ELK PR955 backport is recorded below.' });
  }
  if (sources.length) await writeFile(join(artifactRoot, 'SOURCE-AVAILABILITY'), json({
    schemaVersion: 1, artifact, license: 'EPL-2.0',
    rights: 'Covered preferred source remains available under EPL-2.0, independent of product commercial terms. Redistribution must satisfy EPL section 3; distributor retains section 4 responsibilities. Upstream contributors supply no additional warranty, liability or commercial support.',
    extraction: sources.map(source => `From this installed artifact directory, run: sha256sum ${source.archive}; tar -xzf ${source.archive}. Expected ${source.sha256}. No network, checkout or credentials required. See extracted SOURCE-PROVENANCE.json and elkjs/build.gradle; sibling elk contains preferred Java/Xtend/MELK source, elkjs/src contains authored Java/GWT/JS source.`).join('\n'),
    sources,
  }));
  const assets = ['THIRD-PARTY-NOTICES', ...(sources.length ? ['SOURCE-AVAILABILITY', ...sources.map(item => item.archive)] : [])];
  const inventory = [];
  for (const path of ['LICENSE', ...assets]) {
    const bytes = await readFile(join(artifactRoot, path));
    inventory.push({ path, owner: artifact, role: path === 'LICENSE' ? 'first-party-terms' : 'third-party-obligations', bytes: bytes.length, sha256: hash(bytes) });
  }
  return { notices, sources, assets, inventory };
}

/** Operates only on installed members; expected coverage/text is independently rederived by the gate. */
export async function qualifyLicensing({ artifactRoot, artifact, expected, commercialText, licenseFile = 'LICENSE' }) {
  const failures = [];
  const fail = message => failures.push(`${artifact}: ${message}`);
  let manifest;
  try { manifest = JSON.parse(await readFile(join(artifactRoot, 'package.json'), 'utf8')); }
  catch { fail('missing/invalid package.json'); }
  const licensePath = /^SEE LICENSE IN (.+)$/u.exec(manifest?.license ?? '')?.[1];
  if (!contained(licensePath) || licensePath !== licenseFile) fail(`license manifest path mismatch/outside artifact: ${manifest?.license}`);
  try {
    const bytes = await readFile(join(artifactRoot, licenseFile));
    if (commercialText && !bytes.equals(commercialText)) fail(`incomplete/mismatched commercial ${licenseFile}`);
  } catch { fail(`missing ${licenseFile}`); }
  let notices;
  try { notices = JSON.parse(await readFile(join(artifactRoot, 'THIRD-PARTY-NOTICES'), 'utf8')); }
  catch { fail('missing/invalid THIRD-PARTY-NOTICES'); }
  if (notices) {
    if (json(notices) !== json(expected.notices)) {
      for (const entry of expected.notices.packages) {
        if (!notices.packages?.some(item => json(item) === json(entry))) fail(`THIRD-PARTY-NOTICES unaccounted/incomplete ${entry.name}@${entry.version}`);
      }
      fail('THIRD-PARTY-NOTICES differs from actual shipped derivation');
    }
  }
  if (expected.sources.length) {
    let availability;
    try { availability = JSON.parse(await readFile(join(artifactRoot, 'SOURCE-AVAILABILITY'), 'utf8')); }
    catch { fail('missing/invalid SOURCE-AVAILABILITY'); }
    if (availability && json(availability.sources) !== json(expected.sources)) fail('SOURCE-AVAILABILITY noncorresponding source/version/modifications');
    for (const source of expected.sources) {
      try {
        if (!contained(source.archive)) throw new Error('external source pointer');
        const archive = await readFile(join(artifactRoot, source.archive));
        if (hash(archive) !== source.sha256) throw new Error('source checksum mismatch');
        const actual = inspectTarArchive(archive);
        if (json(actual.files) !== json(source.members)) throw new Error('incomplete/noncorresponding JS/ELK Java/GWT preferred source');
        for (const file of actual.files) if (!contained(file.name)) throw new Error(`unsafe source member ${file.name}`);
      } catch (cause) { fail(`${source.archive}: ${cause.message}`); }
    }
  } else {
    try { await stat(join(artifactRoot, 'SOURCE-AVAILABILITY')); fail('unrelated EPL source attached to EPL-free artifact'); }
    catch (cause) { if (cause.code !== 'ENOENT') throw cause; }
  }
  for (const item of expected.inventory) {
    const path = item.path === 'LICENSE' ? licenseFile : item.path;
    try {
      const bytes = await readFile(join(artifactRoot, path));
      if (bytes.length !== item.bytes || hash(bytes) !== item.sha256) fail(`obligation ownership/byte equality mismatch: ${path}`);
    } catch { fail(`missing obligation inventory member: ${path}`); }
  }
  return { artifact, packageCount: expected.notices.packageCount, spdxTotals: expected.notices.spdxTotals, failures, pass: failures.length === 0 };
}
