import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { mkdir, mkdtemp, readFile, readdir, realpath, stat, writeFile } from 'node:fs/promises';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { constants as zlibConstants, gunzipSync, gzipSync, inflateRawSync } from 'node:zlib';
import { build, version as esbuildVersion } from 'esbuild';
import { collectPackedConsumerQualification } from './consumerQualification.mjs';
import { inspectModuleOwnership } from './moduleOwnership.mjs';

const hash = bytes => `sha256:${createHash('sha256').update(bytes).digest('hex')}`;
const gzipOptions = Object.freeze({ level: 9, strategy: zlibConstants.Z_DEFAULT_STRATEGY, memLevel: 8, windowBits: 15 });
const sharedPackages = ['core', 'model', 'profile'].map(name => `@beehexa/workflow-designer-${name}`);
const errorText = error => error instanceof Error ? error.message : String(error);
const observation = (id, scope, status, samples, details, reason) => ({
  id, unit: 'bytes', scope, status, samples,
  ...(reason === undefined ? {} : { reason }),
  ...(details === undefined ? {} : { details }),
});

async function emittedTree(directory) {
  const files = [];
  const visit = async path => {
    for (const entry of (await readdir(path, { withFileTypes: true })).sort((a, b) => a.name.localeCompare(b.name))) {
      const child = join(path, entry.name);
      if (entry.isDirectory()) await visit(child);
      else if (entry.isFile()) {
        const bytes = await readFile(child);
        files.push({ path: relative(directory, child), bytes: bytes.length, gzipBytes: gzipSync(bytes, gzipOptions).length, sha256: hash(bytes) });
      } else throw new Error(`Unsupported non-regular runtime artifact ${child}; cannot claim complete closure.`);
    }
  };
  await visit(directory);
  return files;
}

/** Read the real tar stream, not the entrypoint or a source-tree estimate. */
export function inspectTarArchive(archive) {
  const tar = gunzipSync(archive);
  const files = [];
  let longName;
  let pax = {};
  const text = bytes => bytes.toString('utf8').replace(/\0.*$/s, '');
  for (let offset = 0; offset + 512 <= tar.length;) {
    const header = tar.subarray(offset, offset + 512);
    if (header.every(byte => byte === 0)) break;
    if ((header[124] & 0x80) !== 0) throw new Error('Unsupported base-256 tar size; unpacked scope unavailable.');
    const size = Number.parseInt(text(header.subarray(124, 136)).trim() || '0', 8);
    if (!Number.isSafeInteger(size) || size < 0 || offset + 512 + size > tar.length) {
      throw new Error('Invalid or truncated tar member.');
    }
    const body = tar.subarray(offset + 512, offset + 512 + size);
    const type = String.fromCharCode(header[156]);
    const prefix = text(header.subarray(345, 500));
    const name = longName ?? pax.path ?? [prefix, text(header.subarray(0, 100))].filter(Boolean).join('/');
    if (type === 'x' || type === 'g') {
      const fields = {};
      for (let cursor = 0; cursor < body.length;) {
        const space = body.indexOf(0x20, cursor);
        const length = Number(body.subarray(cursor, space).toString('ascii'));
        if (space < cursor || !Number.isSafeInteger(length) || length <= 0 || cursor + length > body.length) {
          throw new Error('Invalid tar PAX record.');
        }
        const record = body.subarray(space + 1, cursor + length - 1).toString('utf8');
        const equals = record.indexOf('=');
        fields[record.slice(0, equals)] = record.slice(equals + 1);
        cursor += length;
      }
      if (type === 'g') throw new Error('Global PAX metadata needs explicit unpacked-scope support.');
      pax = fields;
    } else if (type === 'L') {
      longName = text(body);
    } else {
      if (type === '0' || type === '\0') {
        if (pax.size !== undefined && Number(pax.size) !== size) throw new Error('PAX member size mismatch.');
        files.push({ name, size, sha256: hash(body) });
      } else if (type !== '5') {
        throw new Error(`Unsupported tar member type ${JSON.stringify(type)} at ${name}; cannot claim complete unpacked scope.`);
      }
      longName = undefined;
      pax = {};
    }
    offset += 512 + Math.ceil(size / 512) * 512;
  }
  if (files.length === 0) throw new Error('Archive has no regular files.');
  return { sha256: hash(archive), compressedBytes: archive.length, unpackedBytes: files.reduce((sum, file) => sum + file.size, 0), files };
}

/** Retain member metadata so extraction checks the actual ZIP, not a sanitized filename list. */
function vsixDirectory(archive) {
  let end = -1;
  for (let offset = archive.length - 22; offset >= Math.max(0, archive.length - 65557); offset -= 1) {
    if (archive.readUInt32LE(offset) === 0x06054b50 && offset + 22 + archive.readUInt16LE(offset + 20) === archive.length) {
      end = offset;
      break;
    }
  }
  if (end < 0) throw new Error('VSIX has no complete ZIP end record.');
  const count = archive.readUInt16LE(end + 10);
  const directorySize = archive.readUInt32LE(end + 12);
  let offset = archive.readUInt32LE(end + 16);
  if (archive.readUInt16LE(end + 4) !== 0 || archive.readUInt16LE(end + 6) !== 0
      || archive.readUInt16LE(end + 8) !== count || count === 0xffff || directorySize === 0xffffffff
      || offset === 0xffffffff || offset + directorySize > end) {
    throw new Error('Split/ZIP64/truncated VSIX cannot be measured by this reader.');
  }
  const directoryEnd = offset + directorySize;
  const members = [];
  for (let index = 0; index < count; index += 1) {
    if (offset + 46 > directoryEnd || archive.readUInt32LE(offset) !== 0x02014b50) throw new Error('Invalid VSIX central directory.');
    const compressedSize = archive.readUInt32LE(offset + 20);
    const size = archive.readUInt32LE(offset + 24);
    const nameLength = archive.readUInt16LE(offset + 28);
    const extraLength = archive.readUInt16LE(offset + 30);
    const commentLength = archive.readUInt16LE(offset + 32);
    if (size === 0xffffffff || compressedSize === 0xffffffff || offset + 46 + nameLength + extraLength + commentLength > directoryEnd) {
      throw new Error('ZIP64 or truncated VSIX member cannot be measured.');
    }
    const name = archive.subarray(offset + 46, offset + 46 + nameLength).toString('utf8');
    members.push({
      name, size, compressedSize,
      flags: archive.readUInt16LE(offset + 8),
      method: archive.readUInt16LE(offset + 10),
      crc: archive.readUInt32LE(offset + 16),
      mode: archive.readUInt32LE(offset + 38) >>> 16,
      attributes: archive.readUInt32LE(offset + 38) & 0xffff,
      localOffset: archive.readUInt32LE(offset + 42),
    });
    offset += 46 + nameLength + extraLength + commentLength;
  }
  if (members.length === 0 || offset !== directoryEnd) throw new Error('Empty or inconsistent VSIX directory.');
  return { members, directoryStart: directoryEnd - directorySize };
}

/** ZIP central-directory sizes include every shipped member, including manifests/assets. */
export function inspectVsixArchive(archive) {
  const { members } = vsixDirectory(archive);
  const files = members.filter(member => !member.name.endsWith('/'))
    .map(({ name, size, compressedSize }) => ({ name, size, compressedSize }));
  if (files.length === 0) throw new Error('Empty or inconsistent VSIX directory.');
  return { sha256: hash(archive), compressedBytes: archive.length, unpackedBytes: files.reduce((sum, file) => sum + file.size, 0), files };
}

const within = (root, path) => {
  const subpath = relative(root, path);
  return subpath === '' || (!isAbsolute(subpath) && subpath !== '..' && !subpath.startsWith(`..${sep}`));
};

function safeMemberName(name) {
  const parts = name.replace(/\/$/, '').split('/');
  if (!name || name.includes('\\') || name.includes('\0') || isAbsolute(name)
      || /^[a-z]:/i.test(name) || parts.some(part => !part || part === '.' || part === '..' || part.includes(':'))) {
    throw new Error(`Unsafe VSIX member path: ${JSON.stringify(name)}`);
  }
}

function zipCrc(bytes) {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit += 1) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

/** Prepare only the supplied artifact. Runtime admission and stdio probing belong to the caller. */
export async function prepareVsixConsumer({ archivePath, workDirectory }) {
  const archive = await readFile(archivePath);
  // Keep the measurement reader as the archive-format authority used by existing callers.
  inspectVsixArchive(archive);
  const { members, directoryStart } = vsixDirectory(archive);
  const paths = new Map();
  for (const member of members) {
    safeMemberName(member.name);
    const type = member.mode & 0xf000;
    const directory = member.name.endsWith('/');
    if ((type !== 0 && type !== (directory ? 0x4000 : 0x8000))
        || (member.attributes & 0x10) !== 0 && !directory) {
      throw new Error(`Unsafe VSIX member type (symlink or special file): ${member.name}`);
    }
    const key = member.name.replace(/\/$/, '');
    if (paths.has(key)) throw new Error(`Duplicate VSIX member: ${member.name}`);
    paths.set(key, directory);
    const offset = member.localOffset;
    if (offset + 30 > directoryStart || archive.readUInt32LE(offset) !== 0x04034b50) {
      throw new Error(`Invalid VSIX local header: ${member.name}`);
    }
    const nameLength = archive.readUInt16LE(offset + 26);
    const extraLength = archive.readUInt16LE(offset + 28);
    const dataOffset = offset + 30 + nameLength + extraLength;
    const localName = archive.subarray(offset + 30, offset + 30 + nameLength).toString('utf8');
    safeMemberName(localName);
    if (localName !== member.name || archive.readUInt16LE(offset + 8) !== member.method
        || archive.readUInt16LE(offset + 6) !== member.flags || member.flags & (1 | 64)
        || ![0, 8].includes(member.method) || dataOffset + member.compressedSize > directoryStart) {
      throw new Error(`Inconsistent, encrypted or unsupported VSIX member: ${member.name}`);
    }
    member.dataOffset = dataOffset;
  }
  for (const member of members) {
    const parts = member.name.replace(/\/$/, '').split('/');
    for (let count = 1; count < parts.length; count += 1) {
      if (paths.get(parts.slice(0, count).join('/')) === false) {
        throw new Error(`VSIX file/directory collision: ${member.name}`);
      }
    }
  }
  // No member is written until every path, type and local header has passed admission.
  workDirectory = resolve(workDirectory);
  let existingParent = workDirectory;
  for (;;) {
    try {
      if (await realpath(existingParent) !== existingParent) throw new Error('VSIX work directory must not traverse a symlink.');
      break;
    } catch (error) {
      if (error?.code !== 'ENOENT') throw error;
      existingParent = dirname(existingParent);
    }
  }
  await mkdir(workDirectory, { recursive: true });
  if (await realpath(workDirectory) !== workDirectory) throw new Error('VSIX work directory must not traverse a symlink.');
  const extractionRoot = await mkdtemp(join(workDirectory, 'vsix-'));
  for (const member of members) {
    const target = resolve(extractionRoot, member.name);
    if (!within(extractionRoot, target)) throw new Error(`VSIX extraction escape: ${member.name}`);
    const compressed = archive.subarray(member.dataOffset, member.dataOffset + member.compressedSize);
    const bytes = member.method === 0 ? compressed : inflateRawSync(compressed, { maxOutputLength: Math.max(1, member.size) });
    if (bytes.length !== member.size || zipCrc(bytes) !== member.crc) throw new Error(`Corrupt VSIX member: ${member.name}`);
    if (member.name.endsWith('/')) {
      await mkdir(target, { recursive: true });
    } else {
      await mkdir(dirname(target), { recursive: true });
      await writeFile(target, bytes, { flag: 'wx' });
    }
    if (!within(extractionRoot, await realpath(target))) throw new Error(`VSIX real-path escape: ${member.name}`);
  }

  const extensionRoot = join(extractionRoot, 'extension');
  const required = new Set();
  const requirePath = async (base, path, file = true) => {
    if (typeof path !== 'string' || !path) throw new Error(`Missing VSIX artifact path declaration in ${base}`);
    const normalized = path.replace(/^\.\//, '');
    safeMemberName(normalized);
    const target = resolve(base, normalized);
    if (!within(extensionRoot, target)) throw new Error(`Unsafe VSIX artifact reference: ${path}`);
    try {
      const actual = await realpath(target);
      if (!within(extensionRoot, actual) || !within(workDirectory, actual)) throw new Error('path leaves the isolated artifact');
      const metadata = await stat(actual);
      if (file ? !metadata.isFile() : !metadata.isFile() && !metadata.isDirectory()) throw new Error('wrong file type');
      required.add(actual);
      return actual;
    } catch (error) {
      throw new Error(`Required VSIX artifact ${relative(extensionRoot, target)} is unavailable: ${errorText(error)}`);
    }
  };
  const readManifest = async base => JSON.parse(await readFile(await requirePath(base, 'package.json'), 'utf8'));
  const declaredPackage = async (base, manifest, checkFiles = true) => {
    for (const field of ['main', 'browser', 'icon']) {
      if (typeof manifest[field] === 'string') await requirePath(base, manifest[field]);
    }
    const bins = typeof manifest.bin === 'string' ? [manifest.bin] : Object.values(manifest.bin ?? {});
    for (const bin of bins) await requirePath(base, bin);
    const licence = /^SEE LICENSE IN (.+)$/i.exec(manifest.license ?? '')?.[1];
    if (licence) await requirePath(base, licence);
    for (const path of checkFiles ? manifest.files ?? [] : []) {
      if (typeof path !== 'string') throw new Error('Invalid VSIX package files declaration');
      if (!/[*?{[]/.test(path)) await requirePath(base, path, false);
      else if (path.endsWith('/**')) await requirePath(base, path.slice(0, -3), false);
    }
  };
  const manifest = await readManifest(extensionRoot);
  if (typeof manifest.main !== 'string' || typeof manifest.browser !== 'string') throw new Error('VSIX lacks declared Node/browser entries.');
  await declaredPackage(extensionRoot, manifest, false);
  // VSCE's installed asset declarations are authoritative; package.files is a packing whitelist.
  const vsixManifest = await readFile(join(extractionRoot, 'extension.vsixmanifest'), 'utf8');
  const assets = [...vsixManifest.matchAll(/<Asset\b([^>]*)\/?>/g)].map(match =>
    Object.fromEntries([...match[1].matchAll(/\b(Type|Path)\s*=\s*(["'])(.*?)\2/g)]
      .map(attribute => [attribute[1], attribute[3]])));
  if (!assets.some(asset => asset.Type === 'Microsoft.VisualStudio.Services.Content.Details')) {
    throw new Error('VSIX lacks its declared consumer documentation asset.');
  }
  for (const asset of assets) {
    if (typeof asset.Path !== 'string' || !asset.Path.startsWith('extension/')) {
      throw new Error(`Unsafe VSIX asset reference: ${asset.Path}`);
    }
    await requirePath(extensionRoot, asset.Path.slice('extension/'.length));
  }
  for (const field of ['grammars', 'themes', 'iconThemes', 'productIconThemes', 'snippets']) {
    for (const contribution of manifest.contributes?.[field] ?? []) await requirePath(extensionRoot, contribution.path);
  }
  for (const contribution of manifest.contributes?.jsonValidation ?? []) {
    if (!/^https?:\/\//.test(contribution.url)) await requirePath(extensionRoot, contribution.url);
  }
  for (const container of Object.values(manifest.contributes?.viewsContainers ?? {}).flat()) {
    if (typeof container.icon === 'string' && !container.icon.startsWith('$(')) await requirePath(extensionRoot, container.icon);
  }
  // These are the owned staged runtime's paths, not arbitrary contributed command strings.
  const commands = new Set((manifest.contributes?.commands ?? []).map(command => command.command));
  if (commands.has('beehexa.workflowDesigner.installIntellisensePack')) {
    for (const schema of ['designer-profile.schema.json', 'sample-workflow.schema.json']) {
      await requirePath(extensionRoot, `assets/intellisense/${schema}`);
    }
  }
  if (commands.has('beehexa.workflowDesigner.startPlayground')) {
    for (const path of ['dist/playground-bridge-server.cjs', 'assets/playground/index.html',
      'assets/playground/app.js', 'assets/playground/application.html', 'assets/playground/application.js',
      'assets/playground/application.css']) await requirePath(extensionRoot, path);
  }
  await requirePath(extensionRoot, 'dist/nodePorts.node.js');
  await requirePath(extensionRoot, 'THIRD-PARTY-NOTICES');
  const mcpRoot = join(extensionRoot, 'dist/mcp');
  const mcpManifest = await readManifest(mcpRoot);
  await declaredPackage(mcpRoot, mcpManifest);
  await requirePath(mcpRoot, 'THIRD-PARTY-NOTICES');
  const mcpEntry = await requirePath(mcpRoot, 'dist/stdio.js');
  const jsonataRoot = join(extensionRoot, 'dist/node_modules/jsonata');
  const jsonataManifest = await readManifest(jsonataRoot);
  await declaredPackage(jsonataRoot, jsonataManifest, false);
  await requirePath(jsonataRoot, 'LICENSE');
  const resolvedJsonata = createRequire(mcpEntry).resolve('jsonata');
  if (!within(jsonataRoot, resolvedJsonata)) throw new Error(`VSIX JSONata resolved outside its owned runtime: ${resolvedJsonata}`);
  await requirePath(jsonataRoot, relative(jsonataRoot, resolvedJsonata));
  if (commands.has('beehexa.workflowDesigner.installAiToolkit')) {
    const toolkitRoot = join(extensionRoot, 'dist/ai-toolkit');
    await declaredPackage(toolkitRoot, await readManifest(toolkitRoot));
    await requirePath(toolkitRoot, 'THIRD-PARTY-NOTICES');
  }
  const documentFiles = members.filter(member => /^extension\/.+\.md$/i.test(member.name))
    .map(member => resolve(extractionRoot, member.name));
  for (const document of documentFiles) await requirePath(extensionRoot, relative(extensionRoot, document));
  return { extensionRoot, mcpEntry, documentFiles, requiredPaths: [...required] };
}

/** QA only. Builds/archives are produced at invocation, never substituted by historical passes. */
export async function collectArtifactMeasurements({ root, outputDirectory }) {
  root = resolve(root);
  outputDirectory = resolve(outputDirectory);
  await mkdir(outputDirectory, { recursive: true });
  const measurements = [];
  const metadata = {
    node: process.version, esbuild: esbuildVersion,
    production: { minify: true, treeShaking: true, target: 'es2022', format: 'esm', platform: 'browser', define: { 'process.env.NODE_ENV': '"production"' }, tsconfigRaw: { compilerOptions: {} } },
    compression: { algorithm: 'gzip', ...gzipOptions, perFile: true, nodeZlib: process.versions.zlib },
    packageResolution: 'Actual built package export targets; repository source/dist tsconfig path aliases disabled for every consumer.',
    commands: [], bundles: {}, packaging: {},
  };
  const run = async (command, args, cwd) => {
    const record = { command, args, cwd: relative(root, cwd) || '.', startedAt: new Date().toISOString() };
    const chunks = [];
    const result = await new Promise((resolveResult, reject) => {
      const child = spawn(command, args, { cwd, env: { ...process.env, NODE_ENV: 'production' }, stdio: ['ignore', 'pipe', 'pipe'] });
      child.stdout.on('data', bytes => chunks.push(bytes));
      child.stderr.on('data', bytes => chunks.push(bytes));
      child.once('error', reject);
      child.once('close', (code, signal) => resolveResult({ code, signal }));
    }).catch(error => ({ code: null, error: errorText(error) }));
    Object.assign(record, result, { finishedAt: new Date().toISOString() });
    const logFile = join(outputDirectory, `command-${metadata.commands.length + 1}.log`);
    await writeFile(logFile, Buffer.concat(chunks));
    record.log = relative(root, logFile);
    metadata.commands.push(record);
    if (record.code !== 0) throw new Error(`${command} ${args.join(' ')} failed (${record.code ?? record.error}); retained log: ${record.log}`);
    return record;
  };
  const yarn = process.platform === 'win32' ? 'yarn.cmd' : 'yarn';
  const manifests = new Map();
  const manifest = async name => {
    if (!manifests.has(name)) manifests.set(name, JSON.parse(await readFile(join(root, 'packages', `workflow-designer-${name}`, 'package.json'), 'utf8')));
    return manifests.get(name);
  };
  const peerExternals = async name => {
    const peers = Object.keys((await manifest(name)).peerDependencies ?? {}).sort();
    metadata.frameworkPeersExcluded ??= {};
    metadata.frameworkPeersExcluded[name] = peers;
    return peers;
  };
  metadata.dependencyLockSha256 = hash(await readFile(join(root, 'yarn.lock')));
  let packagesError;
  try { await run(yarn, ['build:packages'], root); } catch (error) { packagesError = errorText(error); }

  const bundle = async (name, source, external, platform = 'browser') => {
    if (packagesError) throw new Error(packagesError);
    const directory = join(outputDirectory, 'consumer-bundles', name);
    await mkdir(directory, { recursive: true });
    const entry = join(directory, 'consumer.mjs');
    await writeFile(entry, source);
    const result = await build({
      absWorkingDir: root, stdin: { contents: source, resolveDir: root, sourcefile: 'consumer.mjs', loader: 'js' }, outdir: join(directory, 'emitted'), bundle: true,
      ...metadata.production, platform, splitting: true, sourcemap: false, metafile: true, external, logLevel: 'silent',
    });
    const owner = name === 'node-jsonata-runtime' ? 'jsonata'
      : `@beehexa/workflow-designer-${name === 'representative' ? 'core' : name.split('-')[0]}`;
    const ownership = await inspectModuleOwnership({
      metafile: result.metafile, workingDirectory: root, entry,
      entryPackages: [owner], external,
      mode: name.endsWith('-owned') ? 'owned-slice' : 'library',
      applicationPackages: [], sharedPackages,
    });
    if (!ownership.pass) throw new Error(ownership.failures.join('\n'));
    const files = [];
    for (const [path, output] of Object.entries(result.metafile.outputs)) {
      const bytes = await readFile(isAbsolute(path) ? path : join(root, path));
      if (bytes.length !== output.bytes) throw new Error(`Emitted bytes disagree with esbuild metafile for ${path}.`);
      files.push({ path, identityPath: relative(join(directory, 'emitted'), isAbsolute(path) ? path : join(root, path)), bytes: bytes.length, gzipBytes: gzipSync(bytes, gzipOptions).length, sha256: hash(bytes), inputs: output.inputs, imports: output.imports, entryPoint: output.entryPoint });
    }
    if (files.length === 0) throw new Error(`No consumer artifacts emitted for ${name}.`);
    await writeFile(join(directory, 'metafile.json'), `${JSON.stringify(result.metafile, null, 2)}\n`);
    const details = { platform, ownership, consumer: { path: relative(root, entry), bytes: Buffer.byteLength(source), sha256: hash(Buffer.from(source)) }, files, external, sha256: hash(Buffer.from(JSON.stringify(files.map(file => [file.identityPath, file.sha256])))), gzipBytes: files.reduce((sum, file) => sum + file.gzipBytes, 0), attribution: result.metafile.inputs };
    metadata.bundles[name] = details;
    return details;
  };
  // Node-only originals and the standalone minified diagnostic remain separate from browser transfer.
  // Only an actual final-path consumer can qualify the dynamically resolved worker dependency.
  let hostRuntime;
  let hostRuntimeError;
  try {
    if (packagesError) throw new Error(packagesError);
    const require = createRequire(join(root, 'packages/workflow-designer-core/package.json'));
    const entry = require.resolve('jsonata');
    const manifestPath = require.resolve('jsonata/package.json');
    const packageBytes = await readFile(manifestPath);
    const packageManifest = JSON.parse(packageBytes.toString('utf8'));
    const declared = (await manifest('core')).dependencies.jsonata;
    if (packageManifest.name !== 'jsonata' || packageManifest.version !== declared) {
      throw new Error(`Resolved JSONata identity ${packageManifest.name}@${packageManifest.version} differs from core dependency ${declared}.`);
    }
    const closure = await bundle('node-jsonata-runtime', `export { default } from ${JSON.stringify(entry)};\n`, [], 'node');
    // esbuild's stdin entry is virtual; its actual persisted source is closure.consumer.
    const paths = new Set([manifestPath, entry, join(dirname(manifestPath), 'LICENSE'), join(dirname(manifestPath), packageManifest.typings), ...Object.keys(closure.attribution).filter(path => path !== 'consumer.mjs').map(path => isAbsolute(path) ? path : join(root, path))]);
    const resolvedFiles = [];
    for (const path of [...paths].sort()) {
      const bytes = await readFile(path);
      resolvedFiles.push({ path: relative(root, path), bytes: bytes.length, gzipBytes: gzipSync(bytes, gzipOptions).length, sha256: hash(bytes) });
    }
    hostRuntime = {
      package: packageManifest.name, version: packageManifest.version, declared,
      entry: relative(root, entry), packageManifest: relative(root, manifestPath),
      dependencies: packageManifest.dependencies ?? {}, resolvedFiles, closure,
      sha256: hash(Buffer.from(JSON.stringify(resolvedFiles.map(file => [file.path, file.sha256])))),
      scope: 'Original Node JSONata runtime files resolved from Core, including manifest, executable, declarations and MIT notice. Standalone minification is diagnostic, not a shipped-worker qualification.',
    };
    metadata.hostOnlyRuntime = hostRuntime;
    measurements.push(observation('artifact.jsonata.node.runtime.gzip', hostRuntime.scope, 'measured',
      [resolvedFiles.reduce((sum, file) => sum + file.gzipBytes, 0)], hostRuntime));
  } catch (error) {
    hostRuntimeError = errorText(error);
    metadata.hostOnlyRuntime = { status: 'unavailable', reason: hostRuntimeError };
    measurements.push(observation('artifact.jsonata.node.runtime.gzip', 'Core-owned original Node JSONata runtime files',
      'unavailable', [], undefined, hostRuntimeError));
  }
  const measureBundle = async (id, name, source, excluded, scope) => {
    try {
      const details = await bundle(name, source, excluded);
      measurements.push(observation(id, scope, 'measured', [details.gzipBytes], details));
      return details;
    } catch (error) {
      measurements.push(observation(id, scope, 'unavailable', [], undefined, errorText(error)));
    }
  };
  await measureBundle('artifact.core.gzip', 'core', 'export * from "@beehexa/workflow-designer-core";\nexport { projectRendererNodeDesignPosition } from "@beehexa/workflow-designer-core/internal/renderer-node-geometry";\nexport { createRendererProjectionSnapshot } from "@beehexa/workflow-designer-core/internal/renderer-projection-snapshot";\n', await peerExternals('core'), 'public Core and mandatory adapter-shared private helpers: browser transfer only; complete non-peer static closure; Node worker runtime observed separately');
  for (const adapter of ['vue', 'react', 'vanilla']) {
    const source = `export * from "@beehexa/workflow-designer-${adapter}";\n`;
    const peers = await peerExternals(adapter);
    const owned = await measureBundle(`artifact.${adapter}.owned.gzip`, `${adapter}-owned`, source, [...peers, ...sharedPackages], `${adapter} adapter-owned consumer closure; only its declared peers and explicitly attributed shared packages are external`);
    try {
      const closure = await bundle(`${adapter}-full-closure`, source, peers);
      if (owned) owned.fullClosure = closure;
    } catch (error) {
      metadata.bundles[`${adapter}-full-closure`] = { status: 'unavailable', reason: errorText(error) };
      // Attribution is required evidence even when the owned entry alone was emitted.
      const measured = measurements.find(row => row.id === `artifact.${adapter}.owned.gzip`);
      if (measured.status === 'measured') { measured.status = 'unavailable'; measured.samples = []; measured.reason = `Full closure attribution unavailable: ${errorText(error)}`; }
    }
  }
  await measureBundle('artifact.representative.gzip', 'representative', [
    'import { compile } from "@beehexa/workflow-designer-core";',
    'export function compilePortableProfile(input) { return compile(input); }', '',
  ].join('\n'), await peerExternals('core'), 'tree-shaken public portable profile-to-scene compile: browser transfer only; complete non-peer static closure; original Node worker runtime observed separately');

  const extensionRoot = join(root, 'packages/workflow-designer-vscode');
  let packagingError;
  try {
    if (packagesError) throw new Error(packagesError);
    // Packaging only: never launch original-checkout/floor-host smoke or overwrite its evidence.
    await run(yarn, ['workspace', '@beehexa/workflow-designer-vscode', 'package:vsix'], root);
    const archivePath = join(extensionRoot, 'evidence/workflow-designer-vscode.vsix');
    const bytes = await readFile(archivePath);
    const retainedArchivePath = join(outputDirectory, 'workflow-designer-vscode.vsix');
    const details = { ...inspectVsixArchive(bytes), path: relative(root, retainedArchivePath), compression: 'actual vsce ZIP archive; complete archive byte size, all regular-member uncompressed sizes' };
    for (const required of ['extension/dist/extension.node.js', 'extension/dist/extension.browser.js', 'extension/dist/mcp/dist/index.js', 'extension/dist/mcp/dist/stdio.js', 'extension/assets/playground/app.js']) {
      if (!details.files.some(file => file.name === required)) throw new Error(`Packaged VSIX lacks ${required}.`);
    }
    await writeFile(retainedArchivePath, bytes);
    metadata.packaging.vsix = details;
    measurements.push(observation('artifact.vsix.compressed', 'entire actual VSIX archive including all assets, manifests, bundled dependencies and staged MCP', 'measured', [details.compressedBytes], details));
    measurements.push(observation('artifact.vsix.unpacked', 'all regular files in actual VSIX archive, not dist entrypoints', 'measured', [details.unpackedBytes], details));
  } catch (error) {
    packagingError = errorText(error);
    for (const suffix of ['compressed', 'unpacked']) measurements.push(observation(`artifact.vsix.${suffix}`, 'entire actual VSIX', 'unavailable', [], undefined, packagingError));
  }

  try {
    if (packagesError) throw new Error(packagesError);
    const archivePath = join(outputDirectory, 'workflow-designer-mcp.tgz');
    await run(yarn, ['pack', '--out', archivePath], join(root, 'packages/workflow-designer-mcp'));
    const details = { ...inspectTarArchive(await readFile(archivePath)), path: relative(root, archivePath), compression: 'actual yarn pack gzip tar archive', runtimeDependencies: (await manifest('mcp')).dependencies };
    if (!details.files.some(file => file.name === 'package/dist/stdio.js')) throw new Error('MCP archive lacks runtime stdio entrypoint.');
    // npm pack does not vendor dependencies. Explicitly account for the separate, fully bundled
    // staged runtime closure rather than describe this tarball as the full runtime closure.
    if (packagingError) throw new Error(`MCP tarball emitted, but transitive staged runtime closure unavailable: ${packagingError}`);
    const { measureMcpTree } = await import(pathToFileURL(join(extensionRoot, 'scripts/lib/mcpTreeSize.mjs')).href);
    const staged = await measureMcpTree(pathToFileURL(`${join(extensionRoot, 'dist/mcp')}/`));
    if (staged.fileCount === 0) throw new Error('MCP staged runtime closure is empty.');
    const stagedFiles = await emittedTree(join(extensionRoot, 'dist/mcp'));
    if (stagedFiles.length !== staged.fileCount || stagedFiles.reduce((sum, file) => sum + file.bytes, 0) !== staged.unpackedBytes
        || stagedFiles.reduce((sum, file) => sum + file.gzipBytes, 0) !== staged.compressedBytes) {
      throw new Error('Staged MCP closure disagrees with inherited packaging measurement.');
    }
    details.fullRuntimeClosure = { ...staged, files: stagedFiles, sha256: hash(Buffer.from(JSON.stringify(stagedFiles.map(file => [file.path, file.sha256])))), scope: 'VSIX staged dist/mcp tree with bundled SDK/TOML/core/profile/docs dependency closure; per-file gzip level9 (distinct from npm tarball)' };
    metadata.packaging.mcp = details;
    measurements.push(observation('artifact.mcp.compressed', 'actual published MCP yarn-pack archive (non-vendored runtime dependencies declared; full bundled closure separately retained)', 'measured', [details.compressedBytes], details));
    measurements.push(observation('artifact.mcp.unpacked', 'all regular members of actual published MCP yarn-pack archive; full staged runtime closure separately retained', 'measured', [details.unpackedBytes], details));
  } catch (error) {
    for (const suffix of ['compressed', 'unpacked']) measurements.push(observation(`artifact.mcp.${suffix}`, 'actual MCP package archive and separately attributed staged runtime closure', 'unavailable', [], undefined, errorText(error)));
  }

  try {
    if (packagingError) throw new Error(packagingError);
    const htmlPath = join(extensionRoot, 'assets/playground/index.html');
    const html = await readFile(htmlPath, 'utf8');
    const scriptTags = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi)];
    if (/<(?:link|img|source|iframe|object|embed)\b/i.test(html)) throw new Error('Playground document now loads non-script resources; complete initial transfer needs collection of those actual resources.');
    const htmlBytes = Buffer.from(html);
    const htmlArtifact = { path: relative(root, htmlPath), bytes: htmlBytes.length, gzipBytes: gzipSync(htmlBytes, gzipOptions).length, sha256: hash(htmlBytes) };
    const files = [];
    for (const [, attributes, body] of scriptTags) {
      const src = /\bsrc\s*=\s*["']([^"']+)["']/i.exec(attributes)?.[1];
      if (src === undefined) {
        if (body.trim()) files.push({ path: 'inline-script', bytes: Buffer.byteLength(body), gzipBytes: gzipSync(Buffer.from(body), gzipOptions).length, sha256: hash(Buffer.from(body)) });
      } else {
        if (/^(?:[a-z]+:|\/\/|\/)/i.test(src) || src.includes('..')) throw new Error(`Playground external script ${src} requires network transfer evidence.`);
        const path = join(dirname(htmlPath), src);
        const bytes = await readFile(path);
        files.push({ path: relative(root, path), bytes: bytes.length, gzipBytes: gzipSync(bytes, gzipOptions).length, sha256: hash(bytes) });
      }
    }
    if (files.length === 0) throw new Error('Built playground HTML has no initial application scripts.');
    const { BROWSER_BUILD_TARGET } = await import(
      pathToFileURL(join(root, 'scripts/lib/browserTargetApis.mjs')).href
    );
    const result = await build({
      absWorkingDir: extensionRoot, entryPoints: [join(extensionRoot, 'src/playgroundApp/index.ts')],
      outfile: join(outputDirectory, 'playground/app.js'), bundle: true, minify: true, sourcemap: false,
      external: ['vscode'], format: 'iife', platform: 'browser', target: [BROWSER_BUILD_TARGET], metafile: true, logLevel: 'silent',
    });
    const rebuilt = await readFile(join(outputDirectory, 'playground/app.js'));
    const shipped = await readFile(join(extensionRoot, 'assets/playground/app.js'));
    if (!rebuilt.equals(shipped)) throw new Error('Re-emitted playground provenance differs from shipped production app.');
    await writeFile(join(outputDirectory, 'playground/metafile.json'), `${JSON.stringify(result.metafile, null, 2)}\n`);
    const externalJs = Object.values(result.metafile.outputs).flatMap(output => output.imports).filter(entry => entry.external && !entry.path.startsWith('node:'));
    if (externalJs.length) throw new Error(`Initial playground has unmeasured external imports: ${JSON.stringify(externalJs)}`);
    const initialOutputs = new Set();
    const outputs = result.metafile.outputs;
    const visitStaticImports = outputPath => {
      if (initialOutputs.has(outputPath)) return;
      const output = outputs[outputPath];
      if (!output) throw new Error(`Playground output graph lacks ${outputPath}.`);
      initialOutputs.add(outputPath);
      for (const dependency of output.imports) {
        if (!dependency.external && dependency.kind !== 'dynamic-import') {
          const resolved = outputs[dependency.path] ? dependency.path : relative(extensionRoot, resolve(dirname(resolve(extensionRoot, outputPath)), dependency.path));
          visitStaticImports(resolved);
        }
      }
    };
    const appOutput = Object.keys(outputs).find(path => resolve(extensionRoot, path) === join(outputDirectory, 'playground/app.js'));
    if (!appOutput) throw new Error('Playground provenance has no actual app.js output root.');
    visitStaticImports(appOutput);
    for (const path of initialOutputs) {
      if (path === appOutput) continue;
      const bytes = await readFile(resolve(extensionRoot, path));
      const emittedName = relative(join(outputDirectory, 'playground'), resolve(extensionRoot, path));
      const packagedPath = join(extensionRoot, 'assets/playground', emittedName);
      if (!bytes.equals(await readFile(packagedPath))) throw new Error(`Initial imported output differs from shipped ${packagedPath}.`);
      if (path.endsWith('.js')) files.push({ path: relative(root, packagedPath), bytes: bytes.length, gzipBytes: gzipSync(bytes, gzipOptions).length, sha256: hash(bytes) });
    }
    const lazyOutputs = Object.keys(outputs).filter(path => !initialOutputs.has(path) && path.endsWith('.js'));
    const lazyMeasurements = [];
    for (const path of lazyOutputs) {
      const bytes = await readFile(resolve(extensionRoot, path));
      const emittedName = relative(join(outputDirectory, 'playground'), resolve(extensionRoot, path));
      const packagedPath = join(extensionRoot, 'assets/playground', emittedName);
      const packaged = await readFile(packagedPath);
      if (!bytes.equals(packaged)) throw new Error(`Lazy provenance differs from shipped production output ${packagedPath}.`);
      lazyMeasurements.push(observation(`artifact.lazy.playground-${emittedName.replace(/[^a-z0-9_-]/gi, '-')}.gzip`, 'actual emitted lazy playground JavaScript piece', 'measured', [gzipSync(bytes, gzipOptions).length], { path: relative(root, packagedPath), sha256: hash(bytes), bytes: bytes.length, output: outputs[path] }));
    }
    const initialJsGzipBytes = files.reduce((sum, file) => sum + file.gzipBytes, 0);
    const initialTransferGzipBytes = htmlArtifact.gzipBytes + files.filter(file => file.path !== 'inline-script').reduce((sum, file) => sum + file.gzipBytes, 0);
    const details = { files, html: htmlArtifact, initialTransferGzipBytes, initialJsGzipBytes, metafile: result.metafile, sha256: hash(Buffer.from(JSON.stringify(files))), scriptCount: scriptTags.length, compression: metadata.compression };
    measurements.push(observation('artifact.playground.initial.gzip', 'complete shipped playground initial HTML/CSS and JavaScript transfer including bundled transitive dependencies; framework peers not subtracted', 'measured', [initialTransferGzipBytes], details));
    if (lazyMeasurements.length) measurements.push(...lazyMeasurements);
    else measurements.push(observation('artifact.lazy.playground.gzip', 'actual playground lazy JS pieces', 'not-applicable', [], { outputManifest: outputs, initialOutputs: [...initialOutputs] }, 'Production playground is a single bundled IIFE; graph has no separately emitted lazy JS pieces.'));
  } catch (error) {
    for (const id of ['artifact.playground.initial.gzip', 'artifact.lazy.playground.gzip']) measurements.push(observation(id, 'actual shipped playground scripts/chunks', 'unavailable', [], undefined, errorText(error)));
  }

  try {
    if (packagesError) throw new Error(packagesError);
    const capturePath = join(outputDirectory, 'docs/capture.mjs');
    await mkdir(dirname(capturePath), { recursive: true });
    const result = await build({
      absWorkingDir: root, entryPoints: [join(extensionRoot, 'src/guidelinesView.ts')], outfile: capturePath,
      bundle: true, minify: true, platform: 'node', target: 'es2022', format: 'esm', metafile: true, logLevel: 'silent',
      banner: { js: "import { createRequire as __pipelineCreateRequire } from 'node:module'; const require = __pipelineCreateRequire(import.meta.url);" },
      plugins: [{ name: 'qa-vscode-view-column', setup(plugin) {
        plugin.onResolve({ filter: /^vscode$/ }, () => ({ path: 'vscode', namespace: 'qa-host' }));
        plugin.onLoad({ filter: /.*/, namespace: 'qa-host' }, () => ({ contents: 'export const ViewColumn = { Active: -1 };', loader: 'js' }));
      } }],
    });
    const docs = await import(`${pathToFileURL(capturePath).href}?capture=${Date.now()}`);
    const panel = { webview: { html: '' }, title: '', reveal() {}, dispose() {}, onDidDispose() { return { dispose() {} }; } };
    let panelOptions;
    const command = docs.createWorkflowDesignerGuidelinesCommand({ window: {
      createWebviewPanel(_type, _title, _column, options) { panelOptions = options; return panel; },
      showWarningMessage() { throw new Error('Unexpected documentation warning.'); },
    } });
    const opened = command.openGuidelines();
    if (!opened.ok || !panel.webview.html.startsWith('<!doctype html>')) throw new Error('Actual Guidelines command did not emit documentation HTML.');
    await writeFile(join(outputDirectory, 'docs/index.html'), panel.webview.html);
    await writeFile(join(outputDirectory, 'docs/metafile.json'), `${JSON.stringify(result.metafile, null, 2)}\n`);
    const scripts = [...panel.webview.html.matchAll(/<script\b/gi)];
    if (panelOptions?.enableScripts !== false || scripts.length) throw new Error('Guidelines now has scripts; actual docs transfer collection must include those resources.');
    if (/<(?:link|img|source|iframe|object|embed)\b/i.test(panel.webview.html)) throw new Error('Guidelines now loads external resources; complete initial transfer requires their actual bytes.');
    const details = { htmlSha256: hash(Buffer.from(panel.webview.html)), htmlBytes: Buffer.byteLength(panel.webview.html), htmlGzipBytes: gzipSync(Buffer.from(panel.webview.html), gzipOptions).length, canonicalHash: opened.canonicalHash, enableScripts: panelOptions.enableScripts, scriptCount: 0, capture: 'actual createWorkflowDesignerGuidelinesCommand output; injected panel capture host only; no DOM/render/retention claim', metafile: result.metafile, sha256: hash(Buffer.from(panel.webview.html)) };
    measurements.push(observation('artifact.docs.initial.gzip', 'actual script-free Guidelines HTML and inline CSS initial transfer; host-side modules counted in VSIX', 'measured', [details.htmlGzipBytes], details));
    measurements.push(observation('artifact.lazy.docs.gzip', 'actual Guidelines browser lazy JS pieces', 'not-applicable', [], details, 'Actual Guidelines panel disables scripts and emits script-free HTML; there is no browser JavaScript entrypoint or lazy piece.'));
    command.dispose();
  } catch (error) {
    for (const id of ['artifact.docs.initial.gzip', 'artifact.lazy.docs.gzip']) measurements.push(observation(id, 'actual Guidelines browser initial transfer', 'unavailable', [], undefined, errorText(error)));
  }
  try {
    metadata.qualification = await collectPackedConsumerQualification({
      root,
      outputDirectory: join(outputDirectory, 'consumers'),
      vsixArchive: metadata.packaging.vsix?.path ? resolve(root, metadata.packaging.vsix.path) : undefined,
    });
  } catch (error) {
    metadata.qualification = { schemaVersion: 1, consumers: [], failures: [errorText(error)], inputHashes: {} };
  }
  await writeFile(join(outputDirectory, 'artifact-measurements.json'), `${JSON.stringify({ measurements, metadata }, null, 2)}\n`);
  return { measurements, metadata };
}
