import { execFile } from 'node:child_process';
import { cp, mkdir, mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { promisify } from 'node:util';
import { inspectTarArchive } from '../../qa/designer-profile-pipeline/artifacts.mjs';

const run = promisify(execFile);
export const workflowDesignerRepositoryRoot = fileURLToPath(new URL('../..', import.meta.url));

const packageDirectoryName = artifact => {
  const prefix = '@beehexa/';
  if (!artifact.startsWith(prefix) || artifact.length === prefix.length) {
    throw new Error(`Unsupported packed fixture artifact ${JSON.stringify(artifact)}.`);
  }
  return artifact.slice(prefix.length);
};

const installedPackageRoot = (installRoot, artifact) =>
  join(installRoot, 'node_modules', ...artifact.split('/'));

const pathExists = async path => {
  try {
    await stat(path);
    return true;
  } catch (error) {
    if (error.code === 'ENOENT') return false;
    throw error;
  }
};

export const writeOfflineDenialPreload = async root => {
  const preload = join(root, 'deny-offline-fallbacks.cjs');
  const attempts = join(root, 'offline-attempts.jsonl');
  await writeFile(attempts, '');
  await writeFile(preload, String.raw`
const fs = require('node:fs');
const fsPromises = require('node:fs/promises');
const http = require('node:http');
const https = require('node:https');
const net = require('node:net');
const tls = require('node:tls');
const path = require('node:path');
const { syncBuiltinESMExports } = require('node:module');
const { fileURLToPath } = require('node:url');
const attempts = process.env.WORKFLOW_DESIGNER_OFFLINE_ATTEMPTS;
const http2 = require('node:http2');
const dgram = require('node:dgram');
const repositoryRoot = path.resolve(process.env.WORKFLOW_DESIGNER_REPOSITORY_ROOT);
const describe = value => {
  try { return typeof value === 'string' ? value : JSON.stringify(value); }
  catch { return String(value); }
};
const filesystemPath = value => {
  if (typeof value === 'string' || Buffer.isBuffer(value)) return path.resolve(String(value));
  if (value instanceof URL && value.protocol === 'file:') return path.resolve(fileURLToPath(value));
  return undefined;
};
const insideRepository = value => {
  const candidate = filesystemPath(value);
  return candidate !== undefined
    && (candidate === repositoryRoot || candidate.startsWith(repositoryRoot + path.sep));
};
const deny = (kind, args) => {
  const record = JSON.stringify({ kind, target: describe(args[0]) });
  fs.appendFileSync(attempts, record + '\n');
  throw new Error('STORY_6_26_OFFLINE_ACCESS_DENIED ' + record);
};
const guardRepositoryRead = (owner, name) => {
  const original = owner[name];
  if (typeof original !== 'function') return;
  owner[name] = function (target, ...args) {
    if (insideRepository(target)) return deny('repository.' + name, [target]);
    return original.call(this, target, ...args);
  };
};
for (const name of [
  'access', 'accessSync', 'createReadStream', 'existsSync', 'lstat', 'lstatSync',
  'open', 'openSync', 'opendir', 'opendirSync', 'readFile', 'readFileSync',
  'readdir', 'readdirSync', 'realpath', 'realpathSync', 'stat', 'statSync',
]) guardRepositoryRead(fs, name);
for (const name of [
  'access', 'lstat', 'open', 'opendir', 'readFile', 'readdir', 'realpath', 'stat',
]) guardRepositoryRead(fsPromises, name);
syncBuiltinESMExports();
globalThis.fetch = (...args) => deny('fetch', args);
if ('WebSocket' in globalThis) globalThis.WebSocket = function (...args) { return deny('websocket', args); };
http.request = (...args) => deny('http.request', args);
http.get = (...args) => deny('http.get', args);
https.request = (...args) => deny('https.request', args);
https.get = (...args) => deny('https.get', args);
net.connect = (...args) => deny('net.connect', args);
net.createConnection = (...args) => deny('net.createConnection', args);
net.Socket.prototype.connect = function (...args) { return deny('socket.connect', args); };
tls.connect = (...args) => deny('tls.connect', args);
http2.connect = (...args) => deny('http2.connect', args);
dgram.createSocket = (...args) => deny('dgram.createSocket', args);
`);
  return Object.freeze({ preload, attempts });
};

const command = async (executable, args, cwd) => {
  try {
    const result = await run(executable, [...args], {
      cwd,
      encoding: 'buffer',
      maxBuffer: 32 * 1024 * 1024,
    });
    return result.stdout;
  } catch (error) {
    const failure = error;
    throw new Error(
      `${executable} ${args.join(' ')} failed in ${cwd}: `
      + `${failure.message}${failure.stdout?.length ? `\n${failure.stdout.toString('utf8')}` : ''}`
      + `${failure.stderr?.length ? `\n${failure.stderr.toString('utf8')}` : ''}`,
      { cause: error },
    );
  }
};

const copyExternalDependencyClosure = async (
  installRoot,
  workspaceArtifacts,
) => {
  const sourceNodeModules = join(workflowDesignerRepositoryRoot, 'node_modules');
  const pending = [];
  for (const artifact of workspaceArtifacts) {
    const manifest = JSON.parse(await readFile(
      join(installedPackageRoot(installRoot, artifact), 'package.json'),
      'utf8',
    ));
    pending.push(...Object.keys(manifest.dependencies ?? {}));
  }

  const copied = new Set();
  while (pending.length > 0) {
    const dependency = pending.pop();
    if (workspaceArtifacts.has(dependency) || copied.has(dependency)) continue;
    copied.add(dependency);

    const source = join(sourceNodeModules, ...dependency.split('/'));
    if (!await pathExists(source)) {
      throw new Error(`Packed fixture dependency ${dependency} is not installed at ${source}.`);
    }
    const destination = join(installRoot, 'node_modules', ...dependency.split('/'));
    await mkdir(dirname(destination), { recursive: true });
    await cp(source, destination, { recursive: true, dereference: true });

    const manifest = JSON.parse(await readFile(join(destination, 'package.json'), 'utf8'));
    pending.push(...Object.keys(manifest.dependencies ?? {}));
    for (const optional of Object.keys(manifest.optionalDependencies ?? {})) {
      const optionalSource = join(sourceNodeModules, ...optional.split('/'));
      if (await pathExists(optionalSource)) pending.push(optional);
    }
  }
};

export const createPackedArtifactFixture = async artifacts => {
  const uniqueArtifacts = [...new Set(artifacts)];
  if (uniqueArtifacts.length !== artifacts.length) {
    throw new Error('Packed artifact fixture received duplicate artifact owners.');
  }

  const root = await mkdtemp(join(tmpdir(), 'workflow-designer-docs-offline-'));
  const archiveRoot = join(root, 'archives');
  const extractionRoot = join(root, 'extracted');
  const installRoot = join(root, 'install');
  await Promise.all([
    mkdir(archiveRoot, { recursive: true }),
    mkdir(extractionRoot, { recursive: true }),
    mkdir(join(installRoot, 'node_modules'), { recursive: true }),
  ]);

  let packSequence = 0;
  const pack = async artifact => {
    const directoryName = packageDirectoryName(artifact);
    const packageRoot = join(workflowDesignerRepositoryRoot, 'packages', directoryName);
    const archivePath = join(
      archiveRoot,
      `${directoryName}-${String(packSequence).padStart(2, '0')}.tgz`,
    );
    packSequence += 1;
    await command('yarn', ['pack', '--out', archivePath], packageRoot);
    const archive = inspectTarArchive(await readFile(archivePath));
    return Object.freeze({
      artifact,
      archivePath,
      members: Object.freeze(archive.files
        .map(member => Object.freeze({
          name: member.name,
          size: member.size,
          sha256: member.sha256,
        }))
        .sort((left, right) => left.name.localeCompare(right.name))),
    });
  };

  try {
    const reports = new Map();
    for (const artifact of uniqueArtifacts) {
      const report = await pack(artifact);
      reports.set(artifact, report);
      const extracted = join(extractionRoot, packageDirectoryName(artifact));
      await mkdir(extracted, { recursive: true });
      await command('tar', ['-xzf', report.archivePath, '-C', extracted], root);
      const destination = installedPackageRoot(installRoot, artifact);
      await mkdir(dirname(destination), { recursive: true });
      await cp(join(extracted, 'package'), destination, { recursive: true });
    }
    await copyExternalDependencyClosure(installRoot, new Set(uniqueArtifacts));
    const isolatedCwd = join(root, 'unrelated-documentation-cwd');
    const isolatedHome = join(root, 'isolated-documentation-home');
    await Promise.all([
      mkdir(isolatedCwd, { recursive: true }),
      mkdir(isolatedHome, { recursive: true }),
    ]);
    const denial = await writeOfflineDenialPreload(root);
    const documentationReader = join(root, 'read-packed-documentation.mjs');
    await writeFile(documentationReader, `
import { pathToFileURL } from 'node:url';
const api = await import(pathToFileURL(process.argv[2]).href);
process.stdout.write(JSON.stringify({
  consumerDocumentationManifest: api.consumerDocumentationManifest,
  consumerDocumentationBundle: api.consumerDocumentationBundle,
  consumerDocumentationIndex: api.consumerDocumentationIndex,
  canonicalProfileExamples: api.canonicalProfileExamples,
  consumerDocumentationAssets: api.consumerDocumentationAssets,
  hasAssetValidator: typeof api.validateConsumerDocumentationAssets === 'function',
  hasPackedAssetValidator: typeof api.validatePackedConsumerDocumentationAssets === 'function',
}));
`);

    let disposed = false;
    return {
      root,
      installRoot,
      reports,
      packAgain: pack,
      async readMember(artifact, member) {
        const report = reports.get(artifact);
        if (!report) throw new Error(`Artifact ${artifact} is not part of this packed fixture.`);
        return command('tar', ['-xOzf', report.archivePath, member], root);
      },
      async readDocumentationApi(artifact) {
        if (!reports.has(artifact)) {
          throw new Error(`Artifact ${artifact} is not part of this packed fixture.`);
        }
        await writeFile(denial.attempts, '');
        const entrypoint = join(installedPackageRoot(installRoot, artifact), 'dist/index.js');
        const result = await run(
          process.execPath,
          ['--require', denial.preload, documentationReader, entrypoint],
          {
            cwd: isolatedCwd,
            encoding: 'utf8',
            maxBuffer: 32 * 1024 * 1024,
            env: {
              HOME: isolatedHome,
              PATH: process.env.PATH ?? '/usr/bin:/bin',
              TMPDIR: isolatedHome,
              WORKFLOW_DESIGNER_OFFLINE_ATTEMPTS: denial.attempts,
              WORKFLOW_DESIGNER_REPOSITORY_ROOT: workflowDesignerRepositoryRoot,
            },
          },
        );
        const attempts = await readFile(denial.attempts, 'utf8');
        if (attempts !== '') {
          throw new Error(`Packed documentation attempted an offline fallback:\n${attempts}`);
        }
        if (result.stderr !== '') {
          throw new Error(`Packed documentation child wrote to stderr:\n${result.stderr}`);
        }
        return Object.freeze(JSON.parse(result.stdout));
      },
      async importModule(artifact, relativeEntrypoint = 'dist/index.js') {
        if (!reports.has(artifact)) {
          throw new Error(`Artifact ${artifact} is not part of this packed fixture.`);
        }
        const entrypoint = join(installedPackageRoot(installRoot, artifact), relativeEntrypoint);
        return import(`${pathToFileURL(entrypoint).href}?packed-fixture=${packSequence}`);
      },
      async dispose() {
        if (disposed) return;
        disposed = true;
        await rm(root, { recursive: true, force: true });
      },
    };
  } catch (error) {
    await rm(root, { recursive: true, force: true });
    throw error;
  }
};
