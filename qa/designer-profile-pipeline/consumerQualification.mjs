import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { mkdtemp, mkdir, readFile, readdir, writeFile, rm, stat, realpath, copyFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve, isAbsolute, delimiter } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { qualifyPackedManifest } from './packageBoundaries.mjs';
import { inspectTarArchive, inspectVsixArchive, prepareVsixConsumer } from './artifacts.mjs';
import { inspectModuleOwnership } from './moduleOwnership.mjs';
import { qualifyLicensing } from '../../scripts/lib/artifactLicensing.mjs';

const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const ids = ['packed-exports', 'core-node', 'core-browser', 'vue-browser', 'react-browser', 'vanilla-browser', 'mcp-node', 'vscode-assets'];
const packageName = name => `@beehexa/workflow-designer-${name}`;
const cleanEnvironment = () => {
  const environment = { ...process.env };
  delete environment.NODE_PATH;
  delete environment.NODE_OPTIONS;
  // Do not allow an inherited Yarn project/configuration to redirect the clean installation.
  for (const key of Object.keys(environment)) if (key.startsWith('YARN_')) delete environment[key];
  return environment;
};
const inside = (root, path) => !relative(root, path).startsWith('..') && !isAbsolute(relative(root, path));
const json = async path => JSON.parse(await readFile(path, 'utf8'));
const slash = path => path.replaceAll('\\', '/');

async function command(executable, args, cwd, logPath, timeout = 180000, environment = cleanEnvironment()) {
  const result = await new Promise((resolveResult, reject) => {
    const child = spawn(executable, args, { cwd, env: environment, stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '', stderr = '';
    child.stdout.on('data', bytes => { stdout += bytes; });
    child.stderr.on('data', bytes => { stderr += bytes; });
    const timer = setTimeout(() => { child.kill('SIGKILL'); reject(new Error(`${executable} timed out`)); }, timeout);
    child.on('error', cause => { clearTimeout(timer); reject(cause); });
    child.on('close', code => { clearTimeout(timer); resolveResult({ executable, args, code, stdout, stderr }); });
  });
  await writeFile(logPath, `${JSON.stringify(result, null, 2)}\n`);
  if (result.code !== 0) throw new Error(`${executable} exited ${result.code}; retained log: ${logPath}`);
  return result;
}

async function filesIn(directory) {
  const result = [];
  const visit = async path => {
    for (const entry of (await readdir(path, { withFileTypes: true })).sort((a, b) => a.name.localeCompare(b.name))) {
      const child = join(path, entry.name);
      if (entry.isDirectory()) await visit(child);
      else if (entry.isFile()) result.push(child);
      else throw new Error(`Non-regular shipped artifact: ${child}`);
    }
  };
  await visit(directory);
  return result;
}

async function resolvedPackage(name, from) {
  const require = createRequire(join(from, 'package.json'));
  let path;
  try { path = require.resolve(`${name}/package.json`); }
  catch { path = require.resolve(name); }
  for (let directory = dirname(path);;) {
    try {
      const manifest = await json(join(directory, 'package.json'));
      if (manifest.name === name) return { root: directory, manifest };
    } catch (cause) { if (cause.code !== 'ENOENT') throw cause; }
    const parent = dirname(directory);
    if (parent === directory) throw new Error(`Cannot identify resolved package ${name} from ${from}`);
    directory = parent;
  }
}

const traceInput = () => {
  const shape = geometry => ({ geometry, sizing: { mode: 'fixed', width: 260, height: 76 } });
  const profile = { schemaVersion: 1, metadata: { id: 'packed-worker', name: 'Packed worker' }, activeThemeId: 'light', themes: {}, tokens: {}, shapes: { default: shape('rectangle'), unknown: shape('rectangle'), action: shape('hexagon') }, nodeRules: [{ id: 'packed-jsonata', enabled: true, priority: 1, classifier: { language: 'jsonata', expression: "{'shapeId': 'action'}" } }], connectivityRules: [], canvas: {}, sampleWorkflows: [] };
  const workflow = { id: 'packed-worker', steps: [{ id: 'task', type: 'task', rootStep: true }], subWorkflows: [{ id: 'depth-2', steps: [{ id: 'tier-marker', rootStep: true }], subWorkflows: [{ id: 'depth-3', steps: [{ id: 'tier-marker', rootStep: true }], subWorkflows: [{ id: 'depth-4', steps: [{ id: 'tier-marker', rootStep: true }], subWorkflows: [{ id: 'depth-5', steps: [{ id: 'tier-marker', rootStep: true }] }] }] }] }] };
  return { profileYaml: JSON.stringify(profile), workflow, step: { workflowPath: ['packed-worker'], stepIdentity: 'task' } };
};

/** A tool response is qualified by its classification/trace, never the transport's outer ok. */
function successfulTrace(response) {
  try {
    const payload = JSON.parse(response.result.content[0].text);
    return !response.result.isError && payload.ok === true
      && payload.data.classification.shapeId === 'action'
      && payload.data.trace.winner.ruleId === 'packed-jsonata'
      && payload.data.trace.fallback === null && payload.data.diagnostics.length === 0;
  } catch { return false; }
}

function runtimeUnavailableTrace(response) {
  try {
    const payload = JSON.parse(response.result.content[0].text);
    return payload.data.classification.shapeId === 'unknown'
      && payload.data.trace.winner === null
      && payload.data.diagnostics.some(diagnostic => diagnostic.code === 'DESIGNER_JSONATA_RUNTIME_UNAVAILABLE');
  } catch { return false; }
}

/** Inspect installed content, not source catalogues or generated provenance. */
export function assertPortableMcpDocument(uri, text, machinePaths = []) {
  if (typeof text !== 'string' || !text.trim()) throw new Error(`Missing text body: ${uri}`);
  const normalized = text.replaceAll('\\\\', '\\');
  for (const path of machinePaths.filter(path => path && path !== '/')) {
    const escaped = path.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    if (new RegExp(`(^|[\\s\`"'(=:])${escaped}(?=$|[/\\\\\\s\`"'):,])`, 'm').test(normalized))
      throw new Error(`Machine-local path in ${uri}: ${path}`);
  }
  const machinePath = /(?:^|[\s`"'(=:])((?:[A-Za-z]:[\\/](?!(?:absolute|path)[\\/])|\/(?:home|Users|tmp|config|mnt|workspace|workspaces|build|srv|opt|var|private\/tmp)\/)[^\s`"'<>)}\],;]+)/m.exec(normalized)
    ?? /(?:^|[\s`"'(=:])((?:\\\\[^\\\s<>]+\\[^\\\s<>]+(?:\\[^\s`"'<>)}\],;]+)?)|file:\/\/\/[^\s`"'<>)}\],;]+)/m.exec(text);
  if (machinePath) throw new Error(`Machine-local path in ${uri}: ${machinePath[1]}`);
}

/** The shipped index is Markdown: its counted surface tables carry MIME/access metadata. */
export function indexedMcpDocuments(text, machinePaths = []) {
  assertPortableMcpDocument('bwd://index', text, machinePaths);
  const lines = text.split(/\r?\n/);
  const start = lines.findIndex(line => /^## Complete addressable surface \(\d+\)$/.test(line));
  if (start < 0) throw new Error('bwd://index: complete addressable surface missing');
  const expectedCount = Number(/\((\d+)\)$/.exec(lines[start])[1]);
  const next = lines.findIndex((line, index) => index > start && /^## /.test(line));
  const documents = new Map();
  const cell = value => value.trim().replace(/^`([^`]+)`$/, '$1');
  for (const line of lines.slice(start + 1, next < 0 ? undefined : next)) {
    if (!line.startsWith('|')) continue;
    const cells = line.split('|').slice(1, -1).map(cell);
    if (cells[0] === 'uri' || cells.every(value => /^:?-+:?$/.test(value))) continue;
    const [uri, mimeType, access, identity, description] = cells;
    if (cells.length !== 5 || !/^bwd:\/\/[a-z0-9][a-z0-9/_-]*$/.test(uri ?? '')
      || !/^[a-z][a-z0-9.+-]*\/[a-z0-9.+-]+$/.test(mimeType ?? '')
      || access !== 'resources/read' || !identity || !description)
      throw new Error(`bwd://index: malformed document metadata: ${line}`);
    if (documents.has(uri)) throw new Error(`bwd://index: duplicate document URI: ${uri}`);
    documents.set(uri, { uri, mimeType });
  }
  if (!documents.has('bwd://index') || documents.size !== expectedCount)
    throw new Error(`bwd://index: incomplete addressable surface (${documents.size}/${expectedCount})`);
  // References in later index sections must also resolve, never silently disappear.
  for (const match of text.matchAll(/bwd:\/\/[^\s`"'<>|)]+/g)) {
    const uri = match[0].split('#')[0];
    if (!documents.has(uri)) throw new Error(`bwd://index: unadvertised document link: ${uri}`);
  }
  return [...documents.values()];
}

export function validateMcpDocumentResponse(uri, response, { mimeType, machinePaths = [] } = {}) {
  const contents = response.result?.contents;
  if (response.error || response.result?.isError || !Array.isArray(contents) || contents.length !== 1
    || contents[0]?.uri !== uri || typeof contents[0]?.text !== 'string'
    || typeof contents[0]?.mimeType !== 'string' || (mimeType && contents[0].mimeType !== mimeType))
    throw new Error(`Shipped resource did not resolve a matching text body: ${uri}`);
  assertPortableMcpDocument(uri, contents[0].text, machinePaths);
  return contents;
}

/** Execute inside the admitted runtime; unrelated filesystem errors are not permission proof. */
export function proveMcpRuntimeFilesystem({ positiveFile, checkoutRoot, forbiddenFiles }) {
  const fs = process.getBuiltinModule('fs');
  if (!process.permission || process.permission.has('child') || process.permission.has('fs.read', checkoutRoot))
    throw new Error('MCP runtime filesystem admission missing or overbroad');
  if (!['source', 'bmad', 'sibling'].every(scope => forbiddenFiles.some(control => control.scope === scope)))
    throw new Error('Source, BMAD and sibling runtime read controls are required');
  if (fs.readFileSync(positiveFile, 'utf8') !== 'artifact-directory-read-control')
    throw new Error('Positive artifact-directory read control failed');
  const denied = forbiddenFiles.map(control => {
    try { fs.readFileSync(control.path); }
    catch (cause) {
      if (cause.code === 'ERR_ACCESS_DENIED') return { ...control, code: cause.code };
      throw new Error(`Isolation control did not prove permission denial: ${control.path}: ${cause.code}`);
    }
    throw new Error(`Forbidden runtime read succeeded: ${control.path}`);
  });
  return { model: 'node-permission', positiveFile, positiveRead: true, denied, childProcessAllowed: false };
}

async function mcpProbe(entry, cwd, logPath, { requestTimeout = 20000, includeResources = true, protocolVersion = '2025-11-25', executable = process.execPath, args = [entry], environment = cleanEnvironment(), machinePaths = [] } = {}) {
  const processGroup = process.platform !== 'win32';
  const child = spawn(executable, args, { cwd, env: environment, detached: processGroup, stdio: ['pipe', 'pipe', 'pipe'] });
  const stop = signal => {
    try { if (processGroup && child.pid) process.kill(-child.pid, signal); else child.kill(signal); }
    catch (cause) { if (cause.code !== 'ESRCH') throw cause; }
  };
  let stdout = '', stderr = '', partial = '';
  const pending = new Map();
  child.stderr.on('data', bytes => { stderr += bytes; });
  child.stdout.on('data', bytes => {
    stdout += bytes; partial += bytes;
    for (;;) {
      const end = partial.indexOf('\n');
      if (end < 0) break;
      const line = partial.slice(0, end); partial = partial.slice(end + 1);
      let message; try { message = JSON.parse(line); } catch { continue; }
      pending.get(message.id)?.resolve(message);
    }
  });
  const abort = cause => { for (const value of pending.values()) value.reject(cause); };
  child.on('error', abort);
  child.stdin.on('error', abort);
  child.on('exit', code => abort(new Error(`MCP exited ${code} before answering`)));
  const request = (id, method, params) => new Promise((resolveRequest, reject) => {
    const timer = setTimeout(() => { pending.delete(id); reject(new Error(`${method} timed out`)); }, requestTimeout);
    pending.set(id, {
      resolve: value => { clearTimeout(timer); pending.delete(id); resolveRequest(value); },
      reject: cause => { clearTimeout(timer); pending.delete(id); reject(cause); },
    });
    child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`);
  });
  const observations = { launch: { executable, args, cwd }, input: traceInput(), environment: { NODE_PATH: environment.NODE_PATH ?? null, NODE_OPTIONS: environment.NODE_OPTIONS ?? null } };
  try {
    observations.initialized = await request(1, 'initialize', { protocolVersion, capabilities: {}, clientInfo: { name: 'packed-consumer-qualification', version: '1.0.0' } });
    if (observations.initialized.error || typeof observations.initialized.result?.protocolVersion !== 'string'
      || !observations.initialized.result.protocolVersion)
      throw new Error('MCP initialization/protocol negotiation failed');
    child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' })}\n`);
    observations.trace = await request(2, 'tools/call', { name: 'bwd_trace_node_rule', arguments: observations.input });
    observations.classified = successfulTrace(observations.trace);
    if (includeResources) {
      observations.resources = await request(3, 'resources/list', {});
      if (observations.resources.error || !Array.isArray(observations.resources.result?.resources)) throw new Error('MCP resource inventory unavailable');
      observations.resourceReads = [];
      const indexResponse = await request(4, 'resources/read', { uri: 'bwd://index' });
      const indexContents = validateMcpDocumentResponse('bwd://index', indexResponse, { mimeType: 'text/markdown', machinePaths });
      observations.indexDocuments = indexedMcpDocuments(indexContents[0].text, machinePaths);
      const advertised = new Map(observations.indexDocuments.map(document => [document.uri, document]));
      for (const resource of observations.resources.result.resources) {
        if (!advertised.has(resource.uri) || advertised.get(resource.uri).mimeType !== resource.mimeType)
          throw new Error(`MCP listed resource absent or inconsistent in index: ${resource.uri}`);
      }
      for (const [index, document] of observations.indexDocuments.entries()) {
        const response = document.uri === 'bwd://index' ? indexResponse
          : await request(10 + index, 'resources/read', { uri: document.uri });
        const contents = validateMcpDocumentResponse(document.uri, response, { mimeType: document.mimeType, machinePaths });
        observations.resourceReads.push({ uri: document.uri, contents });
      }
    }
  } catch (cause) { observations.error = cause.message; observations.classified = false; }
  finally {
    child.stdin.end();
    stop('SIGTERM');
    await new Promise(resolveExit => {
      if (child.exitCode !== null || child.signalCode !== null || !child.pid) { resolveExit(); return; }
      const force = setTimeout(() => stop('SIGKILL'), 1000);
      child.once('exit', () => { clearTimeout(force); resolveExit(); });
    });
    stop('SIGKILL');
    await writeFile(logPath, `${JSON.stringify({ ...observations, stdout, stderr }, null, 2)}\n`);
  }
  return observations;
}

/** Reject a linked, globally installed, or checkout-cached server even if its protocol works. */
export async function qualifyMcpLaunchOrigin({ entry, installationRoot, checkoutRoot, expectedSha256 }) {
  const physicalEntry = await realpath(entry);
  const physicalInstallation = await realpath(installationRoot);
  const physicalCheckout = await realpath(checkoutRoot);
  if (physicalEntry !== resolve(entry)) throw new Error('workspace-link: server entry is not its physical identity');
  if (inside(physicalCheckout, physicalEntry)) throw new Error('cached-checkout: server resolves inside the checkout');
  if (!inside(physicalInstallation, physicalEntry)) throw new Error('global-install: server is outside the isolated installation');
  const actualSha256 = digest(await readFile(physicalEntry));
  if (expectedSha256 !== undefined && actualSha256 !== expectedSha256) throw new Error('cached-checkout: installed server differs from the packed artifact');
  return { entry: physicalEntry, installationRoot: physicalInstallation, sha256: actualSha256 };
}

/** Preparation may inspect inputs; only the spawned MCP runtime receives filesystem admission. */
export async function collectMcpLaunchQualification({ root, outputDirectory, archives, vsixArchive }) {
  root = await realpath(root);
  outputDirectory = resolve(outputDirectory);
  await mkdir(outputDirectory, { recursive: true });
  const work = await mkdtemp(join(tmpdir(), 'designer-mcp-launch-'));
  const report = { schemaVersion: 1, cwd: work, controllerNodeVersion: process.version, archives: [], failures: [] };
  try {
    if (inside(root, work) || inside(work, root)) throw new Error('Consumer directory overlaps checkout');
    const environment = cleanEnvironment();
    for (const key of Object.keys(environment)) if (/^npm_config_/i.test(key)) delete environment[key];
    Object.assign(environment, { HOME: join(work, 'home'), TMPDIR: work, TMP: work, TEMP: work,
      npm_config_cache: join(work, 'cache'), npm_config_prefix: join(work, 'prefix'),
      npm_config_userconfig: join(work, 'npmrc'), npm_config_globalconfig: join(work, 'global-npmrc') });
    await mkdir(environment.HOME);
    await writeFile(environment.npm_config_userconfig, '');
    await writeFile(environment.npm_config_globalconfig, '');
    const run = (executable, args, name) => command(executable, args, work, join(outputDirectory, `${name}.json`), 180000, environment);
    for (const [index, archivePath] of archives.entries()) {
      const archive = join(work, `input-${index}.tgz`);
      await copyFile(await realpath(archivePath), archive);
      const inventory = inspectTarArchive(await readFile(archive));
      const memberNames = (await run('tar', ['--quoting-style=literal', '-tzf', archive], `inventory-${index}`)).stdout.trimEnd().split('\n');
      for (const name of [...inventory.files.map(member => member.name), ...memberNames]) {
        if (!name.startsWith('package/') || /[\\\u0000-\u001f\u007f]/.test(name)
          || name.split('/').some(part => part === '..' || part === '.'))
          throw new Error(`Unsafe packed archive member: ${name}`);
      }
      const extraction = join(work, `archive-${index}`);
      await mkdir(extraction);
      await run('tar', ['-xzf', archive, '-C', extraction], `extract-${index}`);
      const manifest = await json(join(extraction, 'package/package.json'));
      report.archives.push({ path: archive, name: manifest.name, version: manifest.version });
    }
    const mcp = report.archives.find(row => row.name === packageName('mcp'));
    if (!mcp) throw new Error('Packed MCP archive missing');
    report.packageVersion = mcp.version;
    const forbiddenFiles = [{ scope: 'source', path: join(root, 'package.json') }];
    let bmad;
    for (let ancestor = root; !bmad;) {
      const candidate = join(ancestor, '_bmad/config.toml');
      try { if ((await stat(candidate)).isFile()) bmad = candidate; }
      catch (cause) { if (cause.code !== 'ENOENT') throw cause; }
      const parent = dirname(ancestor);
      if (parent === ancestor) break;
      ancestor = parent;
    }
    if (!bmad) throw new Error('Existing BMAD isolation control file unavailable');
    forbiddenFiles.push({ scope: 'bmad', path: await realpath(bmad) });
    for (const sibling of await readdir(dirname(root), { withFileTypes: true })) {
      if (!sibling.isDirectory() || sibling.name.startsWith('.') || sibling.name === root.split('/').at(-1)) continue;
      const candidate = join(dirname(root), sibling.name, 'package.json');
      try {
        if ((await stat(candidate)).isFile()) forbiddenFiles.push({ scope: 'sibling', path: await realpath(candidate) });
      } catch (cause) { if (cause.code !== 'ENOENT') throw cause; }
    }
    if (!forbiddenFiles.some(row => row.scope === 'sibling')) throw new Error('Existing sibling isolation control file unavailable');
    // Controller confirms these are real readable paths, not ENOENT mistaken for denial.
    for (const control of forbiddenFiles) await readFile(control.path);
    const positiveFile = join(work, 'read-control.txt');
    await writeFile(positiveFile, 'artifact-directory-read-control');
    const node = await realpath(process.execPath);
    const machinePaths = [root, work, process.env.HOME, dirname(dirname(node)), ...forbiddenFiles.map(row => dirname(row.path))];
    const hook = join(work, 'runtime-admission.cjs');
    const permissions = ['--permission', `--allow-fs-read=${work}`, `--allow-fs-read=${node}`,
      `--allow-fs-write=${work}`, '--allow-worker'];
    const identityPath = join(work, 'runtime-identity.json');
    await writeFile(hook, `
const fs = require('node:fs');
const path = require('node:path');
const { isMainThread } = require('node:worker_threads');
if (isMainThread) {
  const proveFilesystem = ${proveMcpRuntimeFilesystem.toString()};
  const isolation = proveFilesystem(${JSON.stringify({ positiveFile, checkoutRoot: root, forbiddenFiles })});
  const entry = fs.realpathSync(process.argv[1]);
  const manifest = JSON.parse(fs.readFileSync(path.resolve(path.dirname(entry), '../package.json'), 'utf8'));
  fs.writeFileSync(${JSON.stringify(identityPath)}, JSON.stringify({
    entry, nodeVersion: process.version, executable: fs.realpathSync(process.execPath),
    cwd: fs.realpathSync(process.cwd()), packageName: manifest.name, packageVersion: manifest.version,
    isolation
  }));
}
`);
    const shimDirectory = join(work, 'bin');
    await mkdir(shimDirectory);
    const quote = value => "'" + value.replaceAll("'", "'\\''") + "'";
    await writeFile(join(shimDirectory, 'node'), `#!/bin/sh\nexec ${[node, ...permissions, '--require', hook].map(quote).join(' ')} "$@"\n`, { mode: 0o755 });
    // npm prepares the clean cache; the package's real env-node bin crosses the runtime boundary.
    environment.PATH = [shimDirectory, dirname(node), '/usr/bin', '/bin'].join(delimiter);
    const npxCli = join(dirname(dirname(node)), 'lib/node_modules/npm/bin/npx-cli.js');
    await stat(npxCli);
    report.npx = await mcpProbe(undefined, work, join(outputDirectory, 'npx-protocol.json'), {
      executable: node, args: [npxCli, '-y', ...report.archives.map(row => `--package=${row.path}`), 'workflow-designer-mcp'],
      environment, protocolVersion: '2025-06-18', machinePaths,
    });
    const admit = async (probe, scope, expectedVersion) => {
      if (probe.error) throw new Error(`${scope}: ${probe.error}`);
      if (probe.initialized.result?.protocolVersion !== '2025-06-18')
        throw new Error(`${scope}: MCP protocol negotiation mismatch`);
      if (!probe.classified || probe.trace?.result?.content?.length !== 1 || probe.trace.result.content[0].type !== 'text')
        throw new Error(`${scope}: baseline JSONata trace classification failed`);
      const runtime = await json(identityPath);
      runtime.origin = await qualifyMcpLaunchOrigin({ entry: runtime.entry, installationRoot: work, checkoutRoot: root });
      if (runtime.cwd !== await realpath(work) || runtime.executable !== node || runtime.packageName !== packageName('mcp')
        || runtime.packageVersion !== probe.initialized.result?.serverInfo?.version
        || (expectedVersion && runtime.packageVersion !== expectedVersion)) throw new Error(`${scope}: actual server identity mismatch`);
      return runtime;
    };
    report.runtime = await admit(report.npx, 'standalone MCP', mcp.version);
    if (vsixArchive) {
      const copiedVsix = join(work, 'input.vsix');
      await copyFile(await realpath(vsixArchive), copiedVsix);
      const prepared = await prepareVsixConsumer({ archivePath: copiedVsix, workDirectory: join(work, 'vsix') });
      report.vsix = { ...prepared, documentReads: [] };
      for (const file of prepared.documentFiles) {
        assertPortableMcpDocument(file, await readFile(file, 'utf8'), machinePaths);
        report.vsix.documentReads.push(file);
      }
      await rm(identityPath);
      report.vsix.probe = await mcpProbe(prepared.mcpEntry, work, join(outputDirectory, 'vsix-protocol.json'), {
        executable: node, args: [...permissions, '--require', hook, prepared.mcpEntry],
        environment, protocolVersion: '2025-06-18', machinePaths,
      });
      report.vsix.runtime = await admit(report.vsix.probe, 'VSIX MCP');
      if (report.vsix.runtime.entry !== await realpath(prepared.mcpEntry)) throw new Error('VSIX MCP entry identity mismatch');
    }
  } catch (cause) { report.failures.push(cause.message); }
  finally {
    try { await writeFile(join(outputDirectory, 'mcp-launch.json'), JSON.stringify(report, null, 2) + '\n'); }
    finally { await rm(work, { recursive: true, force: true }); }
  }
  return report;
}

const portableCompile = `
import { compile, prepareDesignerProfileYamlImport } from '@beehexa/workflow-designer-core';
import { stringify } from 'yaml';
import { createPipelineFixture, assertFixtureScene } from './fixtures.js';
const fixture = createPipelineFixture('T1');
const prepared = prepareDesignerProfileYamlImport(new TextEncoder().encode(stringify(fixture.profileV0, { aliasDuplicateObjects: false })));
if (!prepared.ok) throw new Error('Packed public profile import rejected: ' + JSON.stringify(prepared.diagnostics));
const compiled = await compile({ profile: prepared.preview.profile, workflow: fixture.workflow, design: fixture.design, registrations: [] });
if (!compiled.ok) throw new Error('Packed public compile rejected: ' + JSON.stringify(compiled.diagnostics));
assertFixtureScene(fixture, compiled.scene);
`;

async function browserSource(root, adapter) {
  const original = await readFile(join(root, 'qa/designer-profile-pipeline/browser.ts'), 'utf8');
  // Owning-application QA geometry and facade logic are reused, without private projection instrumentation.
  const geometry = original.slice(original.indexOf('const finiteBox ='), original.indexOf('function trackInteraction'));
  const facade = original.slice(original.indexOf('function makeDesigner('), original.indexOf('function applyCurrentDesign'));
  if (!geometry.includes('visiblePathIsUnclipped') || !facade.includes('createWorkflowDesignerFacade')) throw new Error('QA browser geometry/facade contract unavailable');
  const imports = {
    vue: `import { createApp, h } from 'vue'; import { VueWorkflowRenderer, projectWorkflowSceneToVueFlow } from '${packageName('vue')}'; import '@vue-flow/core/dist/style.css'; import '@vue-flow/core/dist/theme-default.css';`,
    react: `import { createElement } from 'react'; import { createRoot } from 'react-dom/client'; import { flushSync } from 'react-dom'; import { ReactWorkflowRenderer, projectWorkflowSceneToReactFlow } from '${packageName('react')}'; import '@xyflow/react/dist/style.css';`,
    vanilla: `import { createVanillaWorkflowRenderer, projectWorkflowSceneToVanilla } from '${packageName('vanilla')}';`,
  };
  const mount = {
    vue: `const app = createApp({ render: () => h(VueWorkflowRenderer, props) }); app.mount(surface);`,
    react: `const reactRoot = createRoot(surface); flushSync(() => reactRoot.render(createElement(ReactWorkflowRenderer, props)));`,
    vanilla: `createVanillaWorkflowRenderer({ ...props, container: surface });`,
  };
  const projection = adapter === 'vue' ? 'projectWorkflowSceneToVueFlow(input)' : adapter === 'react' ? 'projectWorkflowSceneToReactFlow(input)' : 'projectWorkflowSceneToVanilla(scene)';
  if (adapter === 'core') return `${portableCompile}
const input = ${JSON.stringify(traceInput())};
const jsonataProfile = prepareDesignerProfileYamlImport(new TextEncoder().encode(input.profileYaml));
if (!jsonataProfile.ok) throw new Error('JSONata profile rejected');
const fallback = await compile({ profile: jsonataProfile.preview.profile, workflow: input.workflow, design: { ...fixture.design, workflowPath: [input.workflow.id] }, registrations: [] });
if (!fallback.ok || !fallback.scene.diagnostics.some(d => d.code === 'DESIGNER_JSONATA_RUNTIME_UNAVAILABLE') || fallback.scene.nodes.some(n => n.classification.shapeId !== 'unknown')) throw new Error('Documented browser JSONata-unavailable fallback not preserved');
window.packedConsumerResult = { nodes: compiled.scene.nodes.length, routes: compiled.scene.routes.length, scene: compiled.scene, browserJsonataFallback: { status: 'documented-unavailable', diagnostics: fallback.scene.diagnostics } };`;
  return `${imports[adapter]}
import { projectWorkflowRendererId, workflowRendererUsesScopedIds, type WorkflowRendererScene } from '${packageName('core')}';
import { createWorkflowDesignerFacade, type WorkflowInteractionHandlers, type WorkflowDesignerFacade } from '${packageName('model')}';
import type { PipelineFixture, PipelineStep } from './fixtures.js';
${portableCompile}
const navigationOperationBudgets = { T1: 1_000_000, T2: 5_000_000, T3: 25_000_000 };
${geometry}
${facade}
const scene = compiled.scene;
const errors = [];
const interactions = [];
const handlers = {
  nodeClick: context => interactions.push(context.sourceStep.id ?? context.sourceStep.key ?? 'anonymous'),
  error: context => errors.push(String(context.error)),
};
const designer = makeDesigner(fixture.design, scene, handlers, navigationOperationBudgets[fixture.tier]);
const props = { workflow: fixture.workflow, scene, designer, handlers };
const input = { workflow: fixture.workflow, scene, availability: designer.getInteractionAvailability() };
const surface = document.getElementById('surface');
${mount[adapter]}
const nodeSelector = ${JSON.stringify(adapter === 'vanilla' ? '[data-hexasync-node-id]' : adapter === 'vue' ? '.vue-flow__node' : '.react-flow__node')};
const edgeSelector = ${JSON.stringify(adapter === 'vanilla' ? '[data-hexasync-route-id]' : adapter === 'vue' ? '.vue-flow__edge' : '.react-flow__edge')};
const pathSelector = 'path.vue-flow__edge-path, path.react-flow__edge-path';
await waitForVisible(() => {
  const nodes = [...surface.querySelectorAll(nodeSelector)], routes = [...surface.querySelectorAll(edgeSelector)];
  const paintContext = { clips: new Map() };
  return !!surface.firstElementChild && positiveBox(surface.firstElementChild)
    && nodes.length === fixture.counts.nodes && nodes.every(positiveBox)
    && routes.length === fixture.counts.routes && routes.every(route => {
      const path = route instanceof SVGPathElement ? route : route.querySelector(pathSelector);
      if (!path || !path.isConnected) return false;
      const box = path.getBoundingClientRect(), style = getComputedStyle(path);
      const length = path.getTotalLength();
      return style.visibility === 'visible' && style.display !== 'none' && Number(style.opacity) > 0
        && finiteBox(box) && (box.width > 0 || box.height > 0) && Number.isFinite(length) && length > 0
        && visiblePathIsUnclipped(path, box, length, surface, paintContext);
    });
}, '${adapter} packed T1 nodes/routes');
const projection = ${projection};
const scopedNodeIds = workflowRendererUsesScopedIds(scene.nodes);
const expectedNodes = new Set(scene.nodes.map(node => projectWorkflowRendererId(scopedNodeIds, node.workflowPath, node.id)));
const expectedRoutes = new Set(scene.routes.map(route => projectWorkflowRendererId(workflowRendererUsesScopedIds(scene.routes), route.workflowPath, route.id)));
if (projection.nodes.some(node => !expectedNodes.delete(node.id)) || expectedNodes.size) throw new Error('Public projection lost node identities');
if (('routes' in projection ? projection.routes : projection.edges).some(route => !expectedRoutes.delete(route.id)) || expectedRoutes.size) throw new Error('Public projection lost route identities');
if (errors.length) throw new Error(errors.join('; '));
const box = element => { const r = element.getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height }; };
const nodeIdentity = element => {
  const renderedId = element.getAttribute('data-id') ?? element.getAttribute('data-hexasync-node-id');
  const source = scene.nodes.find(node => node.id === renderedId
    || projectWorkflowRendererId(scopedNodeIds, node.workflowPath, node.id) === renderedId);
  return { id: source?.id ?? null, renderedId };
};
window.packedConsumerResult = { nodes: fixture.counts.nodes, routes: fixture.counts.routes, scene, interactions,
  geometry: { nodes: [...surface.querySelectorAll(nodeSelector)].map(element => ({ ...nodeIdentity(element), box: box(element) })),
  routes: [...surface.querySelectorAll(edgeSelector)].map(element => { const path = element instanceof SVGPathElement ? element : element.querySelector(pathSelector); return { box: box(path), length: path.getTotalLength() }; }) } };`;
}

/** Exercise release consumers from actual Yarn archives and final VSIX paths in independent realms. */
export async function collectPackedConsumerQualification({ root, outputDirectory, vsixArchive }) {
  root = resolve(root); outputDirectory = resolve(outputDirectory);
  await mkdir(outputDirectory, { recursive: true });
  const inputHashes = {};
  const physicalNodeModules = await realpath(join(root, 'node_modules'));
  const report = { schemaVersion: 1, consumers: [], failures: [], inputHashes };
  const work = await mkdtemp(join(tmpdir(), 'designer-packed-consumers-'));
  const yarn = process.platform === 'win32' ? 'yarn.cmd' : 'yarn';
  const records = new Map();
  const workspaces = new Map();
  const archiveRecords = [];
  const provenancePackages = new Map();
  const durablePath = path => {
    if (!inside(root, path) && inside(physicalNodeModules, path)) path = join(root, 'node_modules', relative(physicalNodeModules, path));
    if (!inside(root, path)) throw new Error(`Retained qualification evidence must have a durable root-relative identity: ${path}`);
    return slash(relative(root, path));
  };
  const bind = async path => { inputHashes[durablePath(path)] = digest(await readFile(path)); };
  const retain = async (id, facts, error) => {
    const status = error ? 'failed' : 'passed';
    const path = join(outputDirectory, `${id}.json`);
    const record = { id, status, ...facts, ...(error ? { reason: error.message ?? String(error) } : {}) };
    const bytes = Buffer.from(`${JSON.stringify(record, null, 2)}\n`);
    await writeFile(path, bytes);
    records.set(id, { ...record, evidence: { path: durablePath(path), sha256: `sha256:${digest(bytes)}` } });
    if (error) report.failures.push(`${id}: ${record.reason}`);
  };
  const exercise = async (id, operation) => {
    const facts = {};
    try { await operation(facts); await retain(id, facts); }
    catch (cause) { await retain(id, facts, cause); }
  };
  const ownership = async (metafile, cwd, entry, roots) => {
    const result = await inspectModuleOwnership({ metafile, workingDirectory: cwd, entry, entryPackages: roots, external: [], mode: 'application', applicationPackages: ['packed-designer-owning-qa'], sharedPackages: [] });
    const providers = new Map();
    for (const input of result.inputs) {
      if (inside(installed, input.realpath) && !inside(join(installed, 'node_modules'), input.realpath)) {
        const retained = join(outputDirectory, relative(installed, input.realpath));
        await bind(retained);
        input.provenance = { path: durablePath(retained), sha256: `sha256:${digest(await readFile(retained))}`, kind: 'retained-owning-qa-source' };
        continue;
      }
      if (!input.package) continue;
      const owner = input.package;
      let original = workspaces.get(owner.name);
      if (!original) {
        original = provenancePackages.get(`${owner.name}@${owner.version}`);
        if (!original) {
          for (const candidate of [root, ...[...workspaces.values()].map(value => value.root)]) {
            try {
              const resolved = await resolvedPackage(owner.name, candidate);
              if (resolved.manifest.version === owner.version) { original = resolved; break; }
            } catch { /* Try the actual importer installations before declaring unavailable provenance. */ }
          }
        }
      }
      if (!original) throw new Error(`No durable current dependency provenance for ${owner.name}@${owner.version}: ${input.path}`);
      const consumedRelative = relative(resolve(cwd, owner.root), input.realpath);
      providers.set(resolve(cwd, owner.root), { name: owner.name, original });
      const source = join(original.root, consumedRelative);
      if (digest(await readFile(source)) !== digest(await readFile(input.realpath))) throw new Error(`Installed consumed module differs from current production input: ${owner.name}: ${consumedRelative}`);
      await bind(source); await bind(join(original.root, 'package.json'));
      input.provenance = { path: durablePath(source), sha256: `sha256:${digest(await readFile(source))}`, manifest: durablePath(join(original.root, 'package.json')), kind: workspaces.has(owner.name) ? 'packed-workspace-input' : 'resolved-registry-input' };
      provenancePackages.set(`${owner.name}@${owner.version}`, original);
    }
    const controllingOwners = [...providers].sort(([left], [right]) => right.length - left.length);
    for (const item of result.inputHashes) {
      const actual = resolve(cwd, item.path);
      let source;
      if (inside(installed, actual) && !inside(join(installed, 'node_modules'), actual)) {
        source = actual === join(installed, 'package.json') ? join(outputDirectory, 'installed-package.json')
          : join(outputDirectory, relative(installed, actual));
      } else {
        const provider = controllingOwners.find(([directory]) => inside(directory, actual));
        if (!provider) throw new Error(`No durable controlling-manifest provenance: ${item.path}`);
        const [directory, { name, original }] = provider;
        const local = relative(directory, actual);
        source = join(original.root, local);
        if (local === 'package.json' && workspaces.has(name)) {
          const bytes = await readFile(actual);
          const packed = archiveRecords.find(record => record.package === name).files.find(file => file.name === 'package/package.json');
          if (`sha256:${digest(bytes)}` !== packed.sha256) throw new Error(`Installed manifest differs from actual packed metadata: ${name}`);
          source = join(outputDirectory, 'installed-manifests', name.replaceAll('/', '-'), 'package.json');
          await mkdir(dirname(source), { recursive: true });
          await writeFile(source, bytes);
        }
      }
      if (`sha256:${digest(await readFile(source))}` !== item.sha256) throw new Error(`Controlling input differs from durable production material: ${item.path}`);
      await bind(source);
    }
    if (!result.pass) throw new Error(result.failures.join('\n'));
    return result;
  };
  const installed = join(work, 'installed');
  const bundles = join(work, 'bundles');
  const jsonataRuntime = async consumerEntry => {
    const core = await resolvedPackage(packageName('core'), installed);
    const runtime = await resolvedPackage('jsonata', core.root);
    const original = await resolvedPackage('jsonata', workspaces.get(packageName('core')).root);
    if (runtime.manifest.version !== core.manifest.dependencies.jsonata || runtime.manifest.version !== original.manifest.version) throw new Error('Packed worker does not resolve the actual Core-owned JSONata identity');
    const runtimeEntry = createRequire(join(core.root, 'package.json')).resolve('jsonata');
    const graph = await build({ absWorkingDir: installed, entryPoints: [runtimeEntry], outfile: join(bundles, 'jsonata-runtime.mjs'), bundle: true, platform: 'node', format: 'esm', metafile: true, write: false, logLevel: 'silent' });
    const inspected = await ownership(graph.metafile, installed, runtimeEntry, ['jsonata']);
    const files = [];
    for (const file of ['package.json', relative(runtime.root, runtimeEntry), runtime.manifest.typings, 'LICENSE']) {
      const bytes = await readFile(join(runtime.root, file)), source = join(original.root, file);
      if (digest(bytes) !== digest(await readFile(source))) throw new Error(`Packed JSONata worker input differs from actual production dependency: ${file}`);
      await bind(source);
      files.push({ path: durablePath(source), sha256: `sha256:${digest(bytes)}`, bytes: bytes.length });
    }
    await writeFile(join(outputDirectory, 'packed-jsonata-metafile.json'), JSON.stringify(graph.metafile, null, 2));
    return { owner: packageName('core'), name: 'jsonata', version: runtime.manifest.version,
      resolutionFrom: 'installed/node_modules/' + packageName('core'),
      ancestry: [[slash(relative(installed, consumerEntry)), 'Core Node evaluator worker', slash(relative(installed, runtimeEntry))]],
      files, ownership: inspected };
  };
  let browser;
  try {
    if (inside(root, work) || inside(work, root)) throw new Error('Clean install must be outside repository ancestors');
    for (let ancestor = dirname(work);;) {
      let exists = false;
      try { await stat(join(ancestor, 'node_modules')); exists = true; }
      catch (cause) { if (cause.code !== 'ENOENT') throw cause; }
      if (exists) throw new Error(`Clean consumer would inherit ancestor dependencies: ${join(ancestor, 'node_modules')}`);
      const parent = dirname(ancestor);
      if (parent === ancestor) break;
      ancestor = parent;
    }
    for (const entry of await readdir(join(root, 'packages'), { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const directory = join(root, 'packages', entry.name);
      const manifest = await json(join(directory, 'package.json'));
      workspaces.set(manifest.name, { root: directory, manifest });
    }
    let installError;
    let installedReady = false;
    await exercise('packed-exports', async facts => {
      const selected = new Set([...workspaces.values()].filter(owner => owner.manifest.name.startsWith('@beehexa/workflow-designer-') && !owner.manifest.private).map(owner => owner.manifest.name));
      const include = name => {
        if (!workspaces.has(name)) return;
        selected.add(name);
        for (const dependency of Object.keys(workspaces.get(name).manifest.dependencies ?? {})) if (!selected.has(dependency)) include(dependency);
      };
      for (const name of [...selected]) include(name);
      const dependencies = {}, resolutions = {};
      facts.archives = archiveRecords;
      for (const name of [...selected].sort()) {
        const owner = workspaces.get(name);
        const path = join(outputDirectory, `${name.replace('@beehexa/', '')}.tgz`);
        await command(yarn, ['pack', '--out', path], owner.root, join(outputDirectory, `pack-${name.replace('@beehexa/', '')}.log`));
        const archive = inspectTarArchive(await readFile(path));
        const extracted = join(work, 'archive-manifests', name.replaceAll('/', '-'));
        await mkdir(extracted, { recursive: true });
        await command('tar', ['-xzf', path, '-C', extracted], work, join(outputDirectory, `inspect-${name.replace('@beehexa/', '')}.log`));
        const manifest = await json(join(extracted, 'package/package.json'));
        const commercial = name.startsWith('@beehexa/workflow-designer-');
        const licenseSha256 = commercial ? `sha256:${digest(await readFile(join(root, 'LICENSE-WORKFLOW-DESIGNER')))}` : undefined;
        const boundary = qualifyPackedManifest(manifest, archive.files, { licenseSha256 });
        if (!boundary.pass) throw new Error(boundary.failures.join('\n'));
        // Preserve MIT siblings; only designer-owned packages use the commercial authority.
        for (const member of archive.files) {
          const source = join(owner.root, member.name.slice('package/'.length));
          if (member.name === 'package/package.json') continue; // Yarn rewrites workspace dependency ranges.
          if (`sha256:${digest(await readFile(source))}` !== member.sha256) throw new Error(`Packed member differs from current shipped input: ${name}/${member.name}`);
          await bind(source);
        }
        await bind(path);
        archiveRecords.push({ package: name, version: manifest.version, archive: durablePath(path), ...archive, manifest, boundary });
        dependencies[name] = `file:${path}`;
        resolutions[name] = `file:${path}`;
        for (const peer of Object.keys(manifest.peerDependencies ?? {})) {
          if (selected.has(peer)) continue;
          const resolved = await resolvedPackage(peer, owner.root);
          dependencies[peer] = resolved.manifest.version;
          provenancePackages.set(`${peer}@${resolved.manifest.version}`, resolved);
        }
      }
      // yaml is an explicit owning QA application dependency used to exercise the public import path.
      const yaml = await resolvedPackage('yaml', root);
      dependencies.yaml = yaml.manifest.version;
      provenancePackages.set(`yaml@${yaml.manifest.version}`, yaml);
      // The QA application supplies the Node/React/Web Bluetooth host declarations its consumers use.
      // These are real current installations, not ambient stubs or suppressed library diagnostics.
      facts.hostTypeProviders = [];
      for (const name of ['@types/node', '@types/react', '@types/react-dom', '@types/web-bluetooth']) {
        const provider = await resolvedPackage(name, root);
        dependencies[name] = provider.manifest.version;
        provenancePackages.set(`${name}@${provider.manifest.version}`, provider);
        facts.hostTypeProviders.push({ name, version: provider.manifest.version });
      }
      const pinnedOwners = new Set();
      const pinClosure = async owner => {
        const physicalOwner = await realpath(owner.root);
        if (pinnedOwners.has(physicalOwner)) return;
        pinnedOwners.add(physicalOwner);
        const importer = workspaces.has(owner.manifest.name) ? owner.manifest.name
          : `${owner.manifest.name}@npm:${owner.manifest.version}`;
        const requiredPeers = Object.keys(owner.manifest.peerDependencies ?? {})
          .filter(name => owner.manifest.peerDependenciesMeta?.[name]?.optional !== true);
        for (const dependency of new Set([...Object.keys(owner.manifest.dependencies ?? {}), ...requiredPeers])) {
          if (selected.has(dependency)) continue;
          const resolved = await resolvedPackage(dependency, owner.root);
          resolutions[`${importer}/${dependency}`] = resolved.manifest.version;
          provenancePackages.set(`${dependency}@${resolved.manifest.version}`, resolved);
          await pinClosure(resolved);
        }
      };
      for (const owner of [...selected].map(name => workspaces.get(name))) await pinClosure(owner);
      for (const owner of [...provenancePackages.values()]) await pinClosure(owner);
      await mkdir(installed, { recursive: true }); await mkdir(bundles, { recursive: true });
      await writeFile(join(installed, 'package.json'), `${JSON.stringify({ name: 'packed-designer-owning-qa', private: true, type: 'module', packageManager: (await json(join(root, 'package.json'))).packageManager, dependencies, resolutions }, null, 2)}\n`);
      await writeFile(join(installed, '.yarnrc.yml'), 'nodeLinker: node-modules\nenableScripts: false\nenableImmutableInstalls: false\n');
      facts.install = await command(yarn, ['install'], installed, join(outputDirectory, 'packed-install.log'), 300000);
      installedReady = true;
      await writeFile(join(outputDirectory, 'installed-package.json'), await readFile(join(installed, 'package.json')));
      await writeFile(join(outputDirectory, 'installed-yarn.lock'), await readFile(join(installed, 'yarn.lock')));
      facts.resolution = [];
      const compiler = await resolvedPackage('typescript', root);
      const typeConsumers = [];
      for (const archive of archiveRecords) {
        const name = archive.package;
        const manifest = archive.manifest;
        const targets = manifest.exports && Object.keys(manifest.exports).some(key => key.startsWith('.')) ? Object.keys(manifest.exports) : ['.'];
        for (const target of targets) {
          if (target.includes('*')) throw new Error(`Wildcard public exports require concrete advertised consumer enumeration: ${name}${target}`);
          const specifier = target === '.' ? name : name + target.slice(1);
          const source = `import * as consumer from ${JSON.stringify(specifier)}; console.log(JSON.stringify({specifier:${JSON.stringify(specifier)},resolved:import.meta.resolve(${JSON.stringify(specifier)}),exports:Object.keys(consumer)}));`;
          const entry = join(installed, 'export-consumer.mjs'); await writeFile(entry, source);
          const output = await command(process.execPath, [entry], installed, join(outputDirectory, `exports-${name.replaceAll('/', '-')}-${target.replaceAll('/', '-')}.log`));
          const resolved = JSON.parse(output.stdout.trim());
          if (!inside(join(installed, 'node_modules'), fileURLToPath(resolved.resolved))) throw new Error(`Public export resolved outside clean installation: ${specifier}`);
          const typeEntry = join(installed, `type-consumer-${typeConsumers.length}.mts`);
          const typeSource = `import type * as PublicTypes from ${JSON.stringify(specifier)};\nexport type PublicKeys = keyof typeof PublicTypes;\n`;
          await writeFile(typeEntry, typeSource);
          await writeFile(join(outputDirectory, `type-consumer-${typeConsumers.length}.mts`), typeSource);
          typeConsumers.push(typeEntry);
          resolved.declarationProbe = `type-consumer-${typeConsumers.length - 1}.mts`;
          facts.resolution.push(resolved);
        }
        for (const target of Object.values(typeof manifest.bin === 'string' ? { bin: manifest.bin } : manifest.bin ?? {})) await readFile(join(installed, 'node_modules', name, target));
      }
      facts.declarations = await command(process.execPath, [
        join(compiler.root, typeof compiler.manifest.bin === 'string' ? compiler.manifest.bin : compiler.manifest.bin.tsc),
        '--noEmit', '--strict', '--module', 'nodenext', '--moduleResolution', 'nodenext',
        '--target', 'ES2022', '--types', 'node,react,react-dom,web-bluetooth', '--traceResolution', '--listFiles', ...typeConsumers,
      ], installed, join(outputDirectory, 'packed-declarations.log'));
      facts.compiler = { name: compiler.manifest.name, version: compiler.manifest.version };
      await bind(join(compiler.root, 'package.json'));
      facts.declarationInputs = [];
      for (const file of facts.declarations.stdout.split('\n').map(line => line.trim()).filter(line => isAbsolute(line))) {
        let source = file;
        if (inside(installed, file)) {
          if (!inside(join(installed, 'node_modules'), file)) source = join(outputDirectory, relative(installed, file));
          else {
            let directory = dirname(file), owner;
            while (inside(installed, directory)) {
              try {
                const manifest = await json(join(directory, 'package.json'));
                if (manifest.name) { owner = { root: directory, manifest }; break; }
              } catch (cause) { if (cause.code !== 'ENOENT') throw cause; }
              directory = dirname(directory);
            }
            if (!owner) throw new Error(`No physical declaration owner: ${file}`);
            const original = workspaces.get(owner.manifest.name)
              ?? provenancePackages.get(`${owner.manifest.name}@${owner.manifest.version}`);
            if (!original) throw new Error(`No durable declaration owner: ${owner.manifest.name}@${owner.manifest.version}`);
            source = join(original.root, relative(owner.root, file));
            await bind(join(original.root, 'package.json'));
          }
          if (digest(await readFile(source)) !== digest(await readFile(file))) throw new Error(`Installed declaration differs from current producer: ${file}`);
        }
        await bind(source);
        facts.declarationInputs.push({ path: durablePath(source), sha256: `sha256:${digest(await readFile(source))}` });
      }
      if (facts.declarationInputs.length === 0) throw new Error('Native compiler did not retain its actual consumed declaration files');
      const exportSource = archiveRecords.flatMap(archive => {
        const keys = archive.manifest.exports && Object.keys(archive.manifest.exports).some(key => key.startsWith('.')) ? Object.keys(archive.manifest.exports) : ['.'];
        return keys.map((key, index) => `export * as ${archive.package.replaceAll(/[^a-zA-Z0-9]/g, '_')}_${index} from ${JSON.stringify(key === '.' ? archive.package : archive.package + key.slice(1))};`);
      }).join('\n');
      const entry = join(installed, 'all-exports.mjs'); await writeFile(entry, exportSource);
      await writeFile(join(outputDirectory, 'all-exports.mjs'), exportSource);
      const result = await build({ absWorkingDir: installed, entryPoints: [entry], outfile: join(bundles, 'all-exports.mjs'), bundle: true, platform: 'node', format: 'esm', metafile: true, write: false, logLevel: 'silent' });
      facts.ownership = await ownership(result.metafile, installed, entry, Object.keys(dependencies));
      await writeFile(join(outputDirectory, 'packed-exports-metafile.json'), JSON.stringify(result.metafile, null, 2));
    });
    if (!installedReady) installError = new Error('Actual packed installation unavailable; see packed-exports evidence');
    const fixtureSource = (await readFile(join(root, 'qa/designer-profile-pipeline/fixtures.ts'), 'utf8')).replaceAll('../../packages/workflow-designer-model/src/index.js', packageName('model')).replaceAll('../../packages/workflow-designer-core/src/index.js', packageName('core'));
    if (!installError) {
      await writeFile(join(installed, 'fixtures.ts'), fixtureSource);
      await writeFile(join(outputDirectory, 'fixtures.ts'), fixtureSource);
      const compiledFixture = await build({ stdin: { contents: fixtureSource, loader: 'ts', sourcefile: 'fixtures.ts' }, format: 'esm', write: false, logLevel: 'silent' });
      await writeFile(join(installed, 'fixtures.js'), compiledFixture.outputFiles[0].contents);
      await writeFile(join(outputDirectory, 'fixtures.js'), compiledFixture.outputFiles[0].contents);
    }
    const require = createRequire(join(root, 'package.json'));
    let playwrightPath;
    try { playwrightPath = require.resolve('playwright'); } catch { playwrightPath = createRequire(require.resolve('@vscode/test-web')).resolve('playwright'); }
    const { chromium } = require(playwrightPath);
    const chromiumExecutable = process.env.DESIGNER_PLAYWRIGHT_CHROMIUM_EXECUTABLE;
    browser = await chromium.launch({
      headless: true,
      args: ['--no-sandbox', '--disable-dev-shm-usage'],
      env: cleanEnvironment(),
      ...(chromiumExecutable ? { executablePath: chromiumExecutable } : {}),
    });
    report.browserPass = {
      engine: 'chromium',
      launches: 1,
      version: browser.version(),
      executable: browser.browserType().executablePath(),
    };
    await exercise('core-node', async facts => {
      if (installError) throw installError;
      const source = `${portableCompile}\nconsole.log(JSON.stringify({ nodes: compiled.scene.nodes.length, routes: compiled.scene.routes.length, scene: compiled.scene }));\n`;
      const entry = join(installed, 'core-node.mjs'); await writeFile(entry, source); await writeFile(join(outputDirectory, 'core-node.mjs'), source);
      const result = await build({ absWorkingDir: installed, entryPoints: [entry], outfile: join(bundles, 'core-node.mjs'), bundle: true, platform: 'node', format: 'esm', metafile: true, write: false, logLevel: 'silent' });
      facts.ownership = await ownership(result.metafile, installed, entry, [packageName('core'), 'yaml']);
      const executed = await command(process.execPath, [entry], installed, join(outputDirectory, 'core-node.log'));
      facts.observed = JSON.parse(executed.stdout.trim());
      await writeFile(join(outputDirectory, 'core-node-metafile.json'), JSON.stringify(result.metafile, null, 2));
    });
    for (const adapter of ['core', 'vue', 'react', 'vanilla']) await exercise(`${adapter}-browser`, async facts => {
      if (installError) throw installError;
      const source = await browserSource(root, adapter);
      const entry = join(installed, `${adapter}-browser.ts`); await writeFile(entry, source); await writeFile(join(outputDirectory, `${adapter}-browser.ts`), source);
      const directory = join(bundles, adapter); await mkdir(directory, { recursive: true });
      const result = await build({ absWorkingDir: installed, entryPoints: [entry], outdir: directory, bundle: true, format: 'esm', splitting: true, platform: 'browser', target: 'es2022', metafile: true, logLevel: 'silent' });
      const roots = [packageName('core'), 'yaml', ...(adapter === 'core' ? [] : [packageName(adapter), packageName('model'), ...Object.keys(workspaces.get(packageName(adapter)).manifest.peerDependencies ?? {})])];
      facts.ownership = await ownership(result.metafile, installed, entry, roots);
      facts.assets = [];
      for (const path of await filesIn(directory)) {
        const bytes = await readFile(path), retained = join(outputDirectory, `${adapter}-${relative(directory, path)}`);
        await mkdir(dirname(retained), { recursive: true });
        await writeFile(retained, bytes);
        await bind(retained);
        facts.assets.push({ path: durablePath(retained), sha256: `sha256:${digest(bytes)}`, bytes: bytes.length });
      }
      await writeFile(join(outputDirectory, `${adapter}-browser-metafile.json`), JSON.stringify(result.metafile, null, 2));
      const chromium = browser.browserType();
      let server;
      try {
        const styles = Object.keys(result.metafile.outputs).filter(path => path.endsWith('.css'))
          .map(path => `<link rel="stylesheet" href="/${slash(relative(directory, resolve(installed, path)))}">`).join('');
        const html = `<!doctype html><html><head>${styles}<style>html,body,#surface{width:1280px;height:800px;margin:0}body{font-family:Arial,sans-serif}#surface{position:relative;overflow:auto}</style></head><body><main id="surface"></main><script type="module" src="/${adapter}-browser.js"></script></body></html>`;
        server = createServer(async (request, response) => {
          try {
            const path = decodeURIComponent(request.url.split('?')[0]);
            if (path === '/') { response.setHeader('content-type', 'text/html'); response.end(html); return; }
            const target = resolve(directory, `.${path}`);
            if (!inside(directory, target)) { response.writeHead(403); response.end(); return; }
            response.setHeader('content-type', path.endsWith('.css') ? 'text/css' : 'application/javascript'); response.end(await readFile(target));
          } catch { response.writeHead(404); response.end(); }
        });
        await new Promise(resolveListen => server.listen(0, '127.0.0.1', resolveListen));
        const origin = `http://127.0.0.1:${server.address().port}`;
        const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1, reducedMotion: 'reduce' });
        const errors = [], responses = [];
        page.on('pageerror', cause => errors.push(cause.message));
        page.on('requestfailed', request => errors.push(`${request.url()}: ${request.failure()?.errorText}`));
        page.on('response', response => { responses.push({ url: response.url().replace(origin, ''), status: response.status() }); if (response.status() >= 400) errors.push(`${response.status()}: ${response.url()}`); });
        facts.errors = errors; facts.responses = responses;
        await page.goto(origin); await page.waitForFunction(() => !!window.packedConsumerResult, null, { timeout: 45000 });
        facts.observed = await page.evaluate(() => window.packedConsumerResult);
        if (adapter !== 'core') {
          const renderedNodeSelector = adapter === 'vanilla' ? '[data-hexasync-node-id]' : adapter === 'vue' ? '.vue-flow__node' : '.react-flow__node';
          const renderedNode = page.locator(renderedNodeSelector).first();
          facts.clickedNodeIdentity = facts.observed.geometry.nodes[0]?.id;
          if (typeof facts.clickedNodeIdentity !== 'string' || facts.clickedNodeIdentity === '') throw new Error('Rendered node identity is unavailable');
          await renderedNode.click();
          await page.waitForFunction(() => window.packedConsumerResult?.interactions?.length === 1);
          facts.interaction = await page.evaluate(() => window.packedConsumerResult.interactions[0]);
          if (facts.interaction !== facts.clickedNodeIdentity) throw new Error(`Interaction identity mismatch: ${facts.interaction}`);
        }
        facts.dom = await page.content(); facts.responses = responses;
        facts.browser = { version: browser.version(), platform: process.platform, executable: chromium.executablePath(), viewport: { width: 1280, height: 800 } };
        const screenshot = join(outputDirectory, `${adapter}-browser.png`); await page.screenshot({ path: screenshot, fullPage: true });
        facts.screenshot = { path: durablePath(screenshot), sha256: `sha256:${digest(await readFile(screenshot))}` };
        if (errors.length) throw new Error(errors.join('\n'));
        await page.close();
      } finally {
        if (server) await new Promise(resolveClose => server.close(resolveClose));
      }
    });
    await exercise('mcp-node', async facts => {
      if (installError) throw installError;
      const owner = workspaces.get(packageName('mcp'));
      const bin = owner.manifest.bin['beehexa-workflow-designer-mcp'];
      const entry = join(installed, 'node_modules', owner.manifest.name, bin);
      const result = await build({ absWorkingDir: installed, entryPoints: [entry], outfile: join(bundles, 'mcp-node.mjs'), bundle: true, platform: 'node', format: 'esm', metafile: true, write: false, logLevel: 'silent' });
      facts.ownership = await ownership(result.metafile, installed, entry, [owner.manifest.name]);
      facts.observed = await mcpProbe(entry, installed, join(outputDirectory, 'mcp-node.log'));
      facts.dynamicDependencies = [await jsonataRuntime(entry)];
      await writeFile(join(outputDirectory, 'mcp-node-metafile.json'), JSON.stringify(result.metafile, null, 2));
      if (!facts.observed.classified || facts.observed.error) throw new Error(`Packed MCP public bin failed actual JSONata action/winning-rule classification: ${facts.observed.error ?? 'classification mismatch'}`);
    });
    await exercise('vscode-assets', async facts => {
      if (!vsixArchive) throw new Error('Actual supplied VSIX archive is unavailable');
      const archive = resolve(vsixArchive), bytes = await readFile(archive);
      const inventory = inspectVsixArchive(bytes);
      await bind(archive);
      // Validate names before extraction; path traversal must never touch repository/workstation files.
      for (const member of inventory.files) if (member.name.startsWith('/') || member.name.includes('\\') || member.name.split('/').includes('..')) throw new Error(`Unsafe VSIX member ${member.name}`);
      const extracted = join(work, 'vsix'); await mkdir(extracted, { recursive: true });
      await command('unzip', ['-q', archive, '-d', extracted], work, join(outputDirectory, 'vsix-extract.log'));
      await filesIn(extracted);
      const extension = join(extracted, 'extension');
      const owner = workspaces.get(packageName('vscode'));
      const retainedArchive = join(outputDirectory, 'qualified-workflow-designer-vscode.vsix'); await writeFile(retainedArchive, bytes); await bind(retainedArchive);
      facts.archive = { ...inventory, path: durablePath(retainedArchive) };
      facts.members = [];
      const licensingPath = join(owner.root, 'evidence/licensing-ownership.json');
      const licensing = await json(licensingPath); await bind(licensingPath);
      const patterns = owner.manifest.files.filter(pattern => !['SOURCE-AVAILABILITY', 'third-party-sources/**'].includes(pattern));
      patterns.push(...licensing.sources.flatMap(source => ['SOURCE-AVAILABILITY', source.archive]));
      for (const pattern of [...new Set(patterns)]) {
        const sourcePath = join(owner.root, pattern);
        const paths = (await stat(sourcePath)).isDirectory() ? await filesIn(sourcePath) : [sourcePath];
        for (const source of paths) {
          const path = slash(relative(owner.root, source));
          const shipped = join(extension, path === 'LICENSE' ? 'LICENSE.txt' : path);
          const shippedBytes = await readFile(shipped), sourceBytes = await readFile(source);
          if (digest(shippedBytes) !== digest(sourceBytes)) throw new Error(`VSIX shipped/build divergence: ${path}`);
          await bind(source);
          facts.members.push({ path: `extension/${path === 'LICENSE' ? 'LICENSE.txt' : path}`, bytes: shippedBytes.length, sha256: `sha256:${digest(shippedBytes)}`, source: durablePath(source) });
        }
      }
      const license = await readFile(join(extension, 'LICENSE.txt'));
      if (digest(license) !== digest(await readFile(join(root, 'LICENSE-WORKFLOW-DESIGNER')))) throw new Error('VSIX commercial license differs from canonical authority');
      const metadataPath = join(owner.root, 'evidence/production-bundle-ownership.json');
      const production = await json(metadataPath); await bind(metadataPath);
      facts.obligationAssets = production.obligationAssets;
      for (const file of production.obligationAssets) {
        const path = file.path === 'LICENSE' ? 'LICENSE.txt' : file.path;
        const shipped = await readFile(join(extension, path));
        if (`sha256:${digest(shipped)}` !== file.sha256 || shipped.length !== file.bytes) throw new Error(`Required licence/source/notice ownership mismatch: ${path}`);
      }
      facts.licensing = await qualifyLicensing({
        artifactRoot: extension, artifact: 'beehexa-corp.workflow-designer-vscode',
        expected: licensing, commercialText: await readFile(join(root, 'LICENSE-WORKFLOW-DESIGNER')),
        licenseFile: 'LICENSE.txt',
      });
      if (!facts.licensing.pass) throw new Error(facts.licensing.failures.join('\n'));
      facts.production = [];
      for (const graph of production.graphs) {
        for (const output of graph.outputs) {
          const shipped = await readFile(join(extension, output.path));
          if (digest(shipped) !== output.sha256 || shipped.length !== output.bytes) throw new Error(`Production metadata differs from shipped output: ${graph.role}/${output.path}`);
        }
        const entry = graph.metafile.outputs[graph.outputs[0].path]?.entryPoint;
        const sourceOwners = [...workspaces.values()].filter(candidate => Object.keys(graph.metafile.inputs).some(input => inside(join(candidate.root, 'src'), resolve(owner.root, input)))).map(candidate => candidate.manifest.name);
        const owned = await inspectModuleOwnership({ metafile: graph.metafile, workingDirectory: owner.root, entry: entry && resolve(owner.root, entry), entryPackages: [owner.manifest.name], external: ['vscode'], mode: 'application', applicationPackages: sourceOwners, sharedPackages: [] });
        if (!owned.pass) throw new Error(owned.failures.join('\n'));
        for (const item of owned.inputHashes) await bind(isAbsolute(item.path) ? item.path : resolve(owner.root, item.path));
        facts.production.push({ role: graph.role, outputs: graph.outputs, ownership: owned });
      }
      facts.dynamicDependencies = production.dynamicDependencies;
      for (const dependency of production.dynamicDependencies) for (const file of dependency.files) {
        const shipped = await readFile(join(extension, file.path));
        if (digest(shipped) !== file.sha256 || shipped.length !== file.bytes) throw new Error(`Required staged runtime identity mismatch: ${file.path}`);
      }
      const entry = join(extension, 'dist/mcp/dist/stdio.js');
      facts.observed = await mcpProbe(entry, extracted, join(outputDirectory, 'vsix-mcp-node.log'));
      if (!facts.observed.classified || facts.observed.error) throw new Error(`Final-path VSIX JSONata classification failed: ${facts.observed.error ?? 'classification mismatch'}`);
      const jsonata = production.dynamicDependencies.find(dependency => dependency.name === 'jsonata' && dependency.platform === 'node');
      if (!jsonata || jsonata.owner !== packageName('core')) throw new Error('Production metadata lacks Core-owned required Node JSONata runtime');
      const runtime = join(extension, dirname(jsonata.entry));
      if (!inside(extracted, runtime)) throw new Error('Required-runtime negative control escaped owned extraction');
      await rm(runtime, { recursive: true });
      const missingFiles = [];
      for (const file of jsonata.files) {
        try {
          await readFile(join(extension, file.path));
          throw new Error(`Removed required runtime remained readable: ${file.path}`);
        } catch (cause) {
          if (cause?.code !== 'ENOENT') throw cause;
          missingFiles.push(file.path);
        }
      }
      facts.missingRuntimeControl = await mcpProbe(
        entry,
        extracted,
        join(outputDirectory, 'vsix-missing-jsonata.log'),
        { requestTimeout: 3000, includeResources: false },
      );
      if (facts.missingRuntimeControl.classified) throw new Error('Removing the owned JSONata runtime incorrectly retained successful Node qualification');
      if (!facts.missingRuntimeControl.error && !runtimeUnavailableTrace(facts.missingRuntimeControl.trace)) {
        throw new Error('Missing owned JSONata runtime produced neither the explicit fallback nor a bounded process/startup failure');
      }
      facts.missingRuntimeControl.qualification = 'failed-as-required';
      facts.missingRuntimeControl.files = missingFiles;
    });
  } catch (cause) {
    for (const id of ids) if (!records.has(id)) await retain(id, {}, cause);
  } finally {
    await browser?.close();
    await rm(work, { recursive: true, force: true });
  }
  for (const id of ids) if (!records.has(id)) await retain(id, {}, new Error('Required consumer was not exercised'));
  report.consumers = ids.map(id => records.get(id));
  for (const path of await filesIn(outputDirectory)) {
    if (path !== join(outputDirectory, 'packed-consumer-qualification.json')) await bind(path);
  }
  report.inputHashes = Object.fromEntries(Object.entries(inputHashes).sort(([a], [b]) => a.localeCompare(b)));
  await writeFile(join(outputDirectory, 'packed-consumer-qualification.json'), `${JSON.stringify(report, null, 2)}\n`);
  return report;
}
