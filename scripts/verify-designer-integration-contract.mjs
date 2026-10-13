import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { cp, mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { promisify } from 'node:util';
import { designerBuildPlan } from './build-designer-package.mjs';
import { inspectTarArchive } from '../qa/designer-profile-pipeline/artifacts.mjs';

const execute = promisify(execFile);
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const packages = ['model', 'profile', 'core', 'docs', 'vanilla', 'mcp'];
const output = resolve(process.env.DESIGNER_INTEGRATION_EVIDENCE ?? join(root, 'qa/designer-integration-contract/evidence'));
await mkdir(output, { recursive: true });
const scratch = await mkdtemp(join(tmpdir(), 'designer-integration-installed-'));
const report = { sourceCommit: (await execute('git', ['rev-parse', 'HEAD'], { cwd: root })).stdout.trim(), sourceTree: (await execute('git', ['rev-parse', 'HEAD^{tree}'], { cwd: root })).stdout.trim(), sourceSha256: {}, commands: [], archives: [], scratch, failures: [] };
const run = async (command, args, cwd) => {
  let result;
  try { result = { ...(await execute(command, args, { cwd, maxBuffer: 64 * 1024 * 1024 })), exitCode: 0 }; }
  catch (error) { result = { stdout: error.stdout ?? '', stderr: error.stderr ?? String(error), exitCode: error.code }; }
  const log = `command-${report.commands.length + 1}.log`;
  await writeFile(join(output, log), result.stdout + result.stderr);
  report.commands.push({ command, args, cwd, exitCode: result.exitCode, log });
  if (result.exitCode !== 0) throw new Error(`${command} ${args.join(' ')}: exit ${result.exitCode}; ${log}`);
  return result.stdout;
};
let browser, server;
try {
  const plan = new Set();
  for (const name of ['docs', 'vanilla', 'mcp']) for (const owner of await designerBuildPlan(root, `@beehexa/workflow-designer-${name}`)) plan.add(owner);
  for (const owner of plan) {
    const cwd = join(root, 'packages', owner.replace('@beehexa/', ''));
    await run('yarn', ['run', 'build'], cwd);
    await run('yarn', ['run', 'typecheck'], cwd);
  }
  const manifests = Object.fromEntries(await Promise.all(packages.map(async name => [name, JSON.parse(await readFile(join(root, `packages/workflow-designer-${name}/package.json`), 'utf8'))])));
  const archives = join(scratch, 'archives');
  await mkdir(archives);
  for (const name of packages) {
    const cwd = join(root, `packages/workflow-designer-${name}`);
    const packed = JSON.parse(await run('npm', ['pack', '--ignore-scripts', '--json', '--pack-destination', archives], cwd))[0];
    const stage = join(scratch, 'stage', name);
    await mkdir(stage, { recursive: true });
    await run('tar', ['-xzf', join(archives, packed.filename), '-C', stage], root);
    const manifest = JSON.parse(await readFile(join(stage, 'package/package.json'), 'utf8'));
    for (const field of ['dependencies', 'peerDependencies']) for (const [dependency, version] of Object.entries(manifest[field] ?? {})) {
      if (!version.startsWith('workspace:')) continue;
      const sibling = dependency.replace('@beehexa/workflow-designer-', '');
      assert.ok(manifests[sibling], `unpacked dependency ${dependency}`);
      manifest[field][dependency] = manifests[sibling].version;
    }
    delete manifest.scripts;
    delete manifest.devDependencies;
    await writeFile(join(stage, 'package/package.json'), JSON.stringify(manifest, null, 2) + '\n');
    const final = JSON.parse(await run('npm', ['pack', '--ignore-scripts', '--json', '--pack-destination', stage], join(stage, 'package')))[0];
    const archive = join(output, `workflow-designer-${name}.tgz`);
    await cp(join(stage, final.filename), archive);
    const inspected = inspectTarArchive(await readFile(archive));
    for (const member of ['package/README.md', 'package/LICENSE', 'package/THIRD-PARTY-NOTICES']) assert.ok(inspected.files.some(file => file.name === member), `${name}: missing ${member}`);
    report.archives.push({ package: manifests[name].name, path: archive, sha256: inspected.sha256 });
  }
  const consumer = join(scratch, 'consumer');
  await mkdir(consumer);
  await writeFile(join(consumer, 'package.json'), JSON.stringify({ private: true, type: 'module', dependencies: Object.fromEntries(report.archives.map(item => [item.package, `file:${item.path}`])), devDependencies: { typescript: '7.0.2', esbuild: '0.28.1' } }));
  await run('npm', ['install', '--ignore-scripts', '--no-audit', '--no-fund'], consumer);
  for (const name of packages) assert.ok((await realpath(join(consumer, 'node_modules/@beehexa', `workflow-designer-${name}`))).startsWith(consumer + '/'));
  const docs = await import(pathToFileURL(join(consumer, 'node_modules/@beehexa/workflow-designer-docs/dist/index.js')).href);
  const document = docs.consumerDocumentationBundle.find(item => item.id === 'embedding-vanilla');
  const section = document.content.slice(document.content.indexOf('## Public host integration contract'));
  assert.ok(section.startsWith('## Public host integration contract'));
  assert.doesNotMatch(section, /HexaSync|dashboard-v2|workflows-automation|control-center|\/config\/|packages\//iu);
  const source = /```ts\n([\s\S]*?)\n```/u.exec(section)?.[1];
  assert.ok(source, 'exact shipped generic TypeScript registration missing');
  await writeFile(join(consumer, 'consumer-registration.ts'), source + '\n');
  await writeFile(join(output, 'installed-consumer-registration.ts'), source + '\n');
  await cp(join(root, 'qa/designer-integration-contract/scenario.mjs'), join(consumer, 'scenario.mjs'));
  await run(join(consumer, 'node_modules/.bin/tsc'), ['--strict', '--target', 'ES2022', '--module', 'NodeNext', '--moduleResolution', 'NodeNext', 'consumer-registration.ts'], consumer);
  report.lifecycle = JSON.parse(await run('node', ['scenario.mjs'], consumer));
  const mcp = await import(pathToFileURL(join(consumer, 'node_modules/@beehexa/workflow-designer-mcp/dist/knowledgeBase.generated.js')).href);
  const knowledge = Object.values(mcp).find(value => Array.isArray(value) && value.some(item => item.uri === document.uri));
  assert.ok(knowledge, 'installed MCP knowledge bundle absent');
  const mcpDocument = knowledge.find(item => item.uri === document.uri);
  assert.equal(mcpDocument.text, document.content);
  report.document = { uri: document.uri, sha256: hash(document.content), sourceSha256: hash(source), mcpIdentical: true };
  await cp(join(root, 'qa/designer-integration-contract/mcp.mjs'), join(consumer, 'mcp.mjs'));
  report.mcp = JSON.parse(await run('node', ['mcp.mjs'], consumer));
  await cp(join(root, 'qa/designer-integration-contract/browser.ts'), join(consumer, 'browser.ts'));
  await cp(join(root, 'examples/workflow-designer/shared'), join(consumer, 'shared'), { recursive: true });
  await run(join(consumer, 'node_modules/.bin/tsc'), ['--noEmit', '--strict', '--allowJs', '--target', 'ES2022', '--module', 'NodeNext', '--moduleResolution', 'NodeNext', '--lib', 'ES2022,DOM,DOM.Iterable', 'browser.ts', 'consumer-registration.ts'], consumer);
  await mkdir(join(consumer, 'dist'));
  await run(join(consumer, 'node_modules/.bin/esbuild'), ['browser.ts', '--bundle', '--format=esm', '--platform=browser', '--target=chrome105', '--outfile=dist/main.js'], consumer);
  for (const name of ['designer.yaml', 'workflow-design.json']) await cp(join(consumer, 'shared', name), join(consumer, 'dist', name));
  await writeFile(join(consumer, 'dist/index.html'), '<!doctype html><html><head><title>Generic consumer integration</title></head><body><h1>Generic consumer integration</h1><h2>Undeclared edit capability</h2><main id="viewer" style="position:relative;height:360px"></main><h2>Declared edit capability</h2><main id="editor" style="position:relative;height:360px"></main><button id="revoke">Revoke editor</button><pre id="result">No consumer edits</pre><script type="module" src="./main.js"></script></body></html>');
  server = createServer(async (request, response) => {
    try {
      const path = resolve(consumer, 'dist', '.' + (request.url === '/' ? '/index.html' : request.url));
      if (!path.startsWith(join(consumer, 'dist') + '/')) { response.writeHead(403).end(); return; }
      response.setHeader('Content-Type', path.endsWith('.js') ? 'text/javascript' : path.endsWith('.html') ? 'text/html' : 'application/octet-stream');
      response.end(await readFile(path));
    } catch { response.writeHead(404).end(); }
  });
  await new Promise(resolveReady => server.listen(0, '127.0.0.1', resolveReady));
  const require = createRequire(import.meta.url);
  const { chromium } = require(require.resolve('playwright', { paths: [dirname(require.resolve('@vscode/test-web'))] }));
  browser = await chromium.launch({ executablePath: process.env.DESIGNER_PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined, headless: true, args: ['--no-sandbox'] });
  const page = await browser.newPage({ viewport: { width: 1280, height: 1100 } });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.waitForFunction(() => window.integrationSmoke !== undefined);
  const before = await page.evaluate(() => window.integrationSmoke.inspect());
  assert.equal(before.readonlyButtons, 0);
  assert.equal(before.editableButtons, 2);
  await page.locator('#editor').getByRole('button', { name: 'Edit step', exact: true }).first().click();
  const edited = await page.evaluate(() => window.integrationSmoke.inspect());
  assert.deepEqual(edited.edits, [['start', 'consumer-approved edit']]);
  assert.equal(edited.sourceUntouched, true);
  await page.screenshot({ path: join(output, 'declared-edit.png'), fullPage: true });
  await page.getByRole('button', { name: 'Revoke editor' }).click();
  const revoked = await page.evaluate(() => window.integrationSmoke.inspect());
  assert.equal(revoked.editableButtons, 0);
  assert.equal(revoked.active, false);
  const cachedError = await page.evaluate(() => { try { window.integrationSmoke.invokeCached(); return null; } catch (error) { return error.message; } });
  assert.match(cachedError, /inactive or revoked/);
  await page.screenshot({ path: join(output, 'revoked-edit.png'), fullPage: true });
  await page.evaluate(() => window.integrationSmoke.dispose());
  assert.deepEqual(errors, []);
  report.browser = { before, edited, revoked, cachedError, errors, screenshots: ['declared-edit.png', 'revoked-edit.png'] };
  await page.close();
  const sourceFiles = ['scripts/verify-designer-integration-contract.mjs', 'qa/designer-integration-contract/scenario.mjs', 'qa/designer-integration-contract/browser.ts', 'qa/designer-integration-contract/mcp.mjs', '.github/workflows/designer-profile-pipeline.yml', 'packages/workflow-designer-docs/src/__tests__/consumerDocumentationVanillaMount.atdd.spec.ts', 'packages/workflow-designer-docs/src/integrationContract.ts', 'packages/workflow-designer-docs/src/consumerDocumentation.ts', 'packages/workflow-designer-docs/src/topicRecords.ts', 'packages/workflow-designer-docs/release/canonical-guidelines.json', 'packages/workflow-designer-docs/release/diagnostic-reference.md', 'packages/workflow-designer-mcp/src/knowledgeBase.generated.ts', 'packages/workflow-designer-model/src/hostRegistration.ts', 'packages/workflow-designer-model/README.md', 'CHANGELOG.md'];
  sourceFiles.push('packages/workflow-designer-mcp/evidence/designer-knowledge-inventory.json', 'packages/workflow-designer-mcp/src/__tests__/knowledgeIndex.spec.ts');
  for (const file of sourceFiles) report.sourceSha256[file] = hash(await readFile(join(root, file)));
  console.log(`Installed integration passed: ${report.lifecycle.diagnostics.length} diagnostics, exact generic TypeScript, ${report.archives.length} packed artifacts, visible capability/invocation/revocation.`);
} catch (error) { report.failures.push(error.message); throw error; }
finally {
  await browser?.close();
  if (server) await new Promise(resolveClosed => server.close(resolveClosed));
  await writeFile(join(output, 'proof.json'), JSON.stringify(report, null, 2) + '\n');
  if (process.env.DESIGNER_INTEGRATION_KEEP !== '1') await rm(scratch, { recursive: true, force: true });
}
