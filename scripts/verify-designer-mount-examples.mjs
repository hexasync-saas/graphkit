import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { cp, mkdir, mkdtemp, readFile, readdir, realpath, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, join, posix, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { promisify } from 'node:util';
import { inspectTarArchive } from '../qa/designer-profile-pipeline/artifacts.mjs';
import { designerBuildPlan } from './build-designer-package.mjs';
import { qualifyLicensing } from './lib/artifactLicensing.mjs';

const execute = promisify(execFile);
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const modes = ['vue', 'react', 'vanilla'];
const semver = createRequire(import.meta.url)('semver');
const frameworks = ['vue', '@vue-flow/core', 'react', 'react-dom', '@xyflow/react'];
const developmentReadmePath = new RegExp(String.raw`(?:\.\.\/|\/config\/|${['_', 'bmad'].join('')}\/|${['hexasync', 'ideation', 'hub'].join('-')}\/)`, 'u');

export function qualifyReadmeSource(manifest, prose) {
  if (prose === undefined) return [`${manifest.name}: README missing in source`];
  const failures = [];
  if (!manifest.private && !manifest.files.includes('README.md')) failures.push(`${manifest.name}: README missing from files inclusion`);
  const documented = label => [...prose.matchAll(new RegExp(`^- \\*\\*${label}:\\*\\* (.+)$`, 'gmu'))].at(-1)?.[1];
  const codeValues = value => [...(value ?? '').matchAll(/`([^`]+)`/gu)].map(match => match[1]).sort();
  const sameValues = (left, right) => JSON.stringify(left) === JSON.stringify(right.sort());
  if (!sameValues(codeValues(documented('Exports')), Object.keys(manifest.exports))) failures.push(`${manifest.name}: exports differ from manifest`);
  const dependencies = Object.entries(manifest.dependencies ?? {}).filter(([name]) => name.startsWith('@beehexa/workflow-designer-')).map(([name, range]) => `${name}@${range}`);
  if (!sameValues(codeValues(documented('Direct Workflow Designer dependencies')), dependencies)) failures.push(`${manifest.name}: direct dependencies differ from manifest`);
  for (const [name, range] of Object.entries(manifest.peerDependencies ?? {})) {
    if (!prose.includes(`\`${name}@${range}\``)) failures.push(`${manifest.name}: undocumented peer ${name}@${range}`);
  }
  for (const field of ['**Role:**', '**Graph position / direct edges:**', '**Domain neutrality:**', '## Canonical Workflow Designer Guidelines', 'separately published']) {
    if (!prose.includes(field)) failures.push(`${manifest.name}: missing consumer contract ${field}`);
  }
  const key = manifest.name.split('workflow-designer-')[1];
  const role = ['core', 'vue', 'react', 'vanilla', 'mcp', 'vscode'].includes(key) ? 'Consumer entrypoint' : 'Low-level extension point';
  const roles = [...prose.matchAll(/^- \*\*Role:\*\* (.+)$/gmu)].map(match => match[1]);
  if (roles.length !== 1 || roles[0] !== role) failures.push(`${manifest.name}: expected exactly one role ${role}`);
  if (!prose.includes(`**Manifest version:** \`${manifest.version}\``)) failures.push(`${manifest.name}: stale manifest version`);
  for (const name of ['profile-flow', 'vue', 'react', 'vanilla', 'playground']) {
    if (!prose.includes(`\`@beehexa/hexasync-workflow-${name}\``)) failures.push(`${manifest.name}: missing separately published product ${name}`);
  }
  if (!prose.includes('`@beehexa/hexasync-template-*`')) failures.push(`${manifest.name}: missing separately published template family`);
  if (['model', 'profile', 'core', 'vue', 'react', 'vanilla', 'docs', 'intellisense', 'mcp'].includes(key) && !prose.includes('**Domain neutrality:** Qualified neutral')) failures.push(`${manifest.name}: missing qualified neutrality`);
  if (['sources', 'playground'].includes(key) && !prose.includes('**Domain neutrality:** Not neutral')) failures.push(`${manifest.name}: missing neutrality exception`);
  for (const [name, range] of Object.entries(manifest.peerDependencies ?? {})) {
    const line = prose.split('\n').find(line => line.includes(`\`${name}@${range}\``));
    const optional = manifest.peerDependenciesMeta?.[name]?.optional === true;
    if (!line?.includes(optional ? 'optional' : 'required')) failures.push(`${manifest.name}: wrong peer optionality ${name}`);
  }
  if (developmentReadmePath.test(prose)) failures.push(`${manifest.name}: README depends on a development-tree path`);
  return failures;
}

export function qualifyReadmeArchive(name, files) {
  return files.includes('package/README.md') ? [] : [`${name}: README missing inside archive`];
}

export function qualifyInstalledManifest(expected, manifest, installedVersions) {
  const failures = [];
  if (manifest.name !== expected) failures.push(`${expected}: wrong resolved name ${manifest.name}`);
  const required = expected === '@beehexa/workflow-designer-vue' ? { vue: '^3.5.0', '@vue-flow/core': '^1.47.0' }
    : expected === '@beehexa/workflow-designer-react' ? { react: '^19.0.0', 'react-dom': '^19.0.0', '@xyflow/react': '^12.11.6' } : {};
  for (const [name, range] of Object.entries(required)) {
    if (manifest.peerDependencies?.[name] !== range || manifest.peerDependenciesMeta?.[name]?.optional) failures.push(`${expected}: required peer declaration ${name}@${range}`);
  }
  for (const field of ['dependencies', 'optionalDependencies', 'peerDependencies']) {
    for (const [specifier, range] of Object.entries(manifest[field] ?? {})) {
      if (specifier.startsWith('@beehexa/hexasync-workflow-')) failures.push(`${expected}: wrong-family specifier ${specifier}`);
      if (range.startsWith('workspace:')) failures.push(`${expected}: unresolved specifier ${specifier}@${range}`);
      if (field !== 'peerDependencies' || manifest.peerDependenciesMeta?.[specifier]?.optional) continue;
      const version = installedVersions[specifier];
      if (!version) failures.push(`${expected}: missing peer ${specifier}@${range}`);
      else if (!semver.satisfies(version, range)) failures.push(`${expected}: incompatible peer ${specifier}@${version} requires ${range}`);
    }
  }
  if (expected === '@beehexa/workflow-designer-vanilla') {
    if (Object.hasOwn(manifest, 'peerDependencies')) failures.push(`${expected}: must declare no peerDependencies`);
    for (const name of frameworks) if (installedVersions[name]) failures.push(`${expected}: unexpected framework ${name}@${installedVersions[name]}`);
  }
  return failures;
}

/** Native positioning plus visible restored geometry, not an import-text check. */
export function qualifyMountGeometry(mode, observation) {
  const failures = [];
  if (observation.nodes.length !== 2) failures.push(`${mode}: expected both consumer workflow nodes`);
  for (const node of observation.nodes) {
    if (node.position !== 'absolute') failures.push(`${mode}: required graph stylesheet missing: native node is ${node.position}`);
    if (node.width < 150 || node.height < 70 || node.x < 0 || node.y < 0 || node.x + node.width > observation.width || node.y + node.height > observation.height) failures.push(`${mode}: node geometry is invisible or clipped`);
  }
  const start = observation.nodes.find(node => node.label.includes('Start'));
  if (!start || Math.abs(start.authoredX - 310) > 0.1 || Math.abs(start.authoredY - 145) > 0.1) failures.push(`${mode}: exported Start position was not restored`);
  if (!start || !start.paints.includes('rgb(34, 197, 94)')) failures.push(`${mode}: exported green profile theme was not rendered`);
  return failures;
}

export async function qualifyInstalledConsumer(consumer, mode) {
  const installedVersions = {};
  for (const name of frameworks) {
    try { installedVersions[name] = JSON.parse(await readFile(join(consumer, 'node_modules', name, 'package.json'), 'utf8')).version; }
    catch (error) { if (error.code !== 'ENOENT') throw error; }
  }
  const closure = [];
  for (const name of ['model', 'profile', 'core', mode]) {
    const expected = `@beehexa/workflow-designer-${name}`;
    const installed = await realpath(join(consumer, 'node_modules', expected));
    if (!installed.startsWith(consumer + '/')) throw new Error(`workspace link escaped installed ${mode}: ${installed}`);
    const actual = JSON.parse(await readFile(join(installed, 'package.json'), 'utf8'));
    const failures = qualifyInstalledManifest(expected, actual, installedVersions);
    if (failures.length) throw new Error(failures.join('\n'));
    const imports = [];
    const scan = async directory => {
      for (const entry of await readdir(directory, { withFileTypes: true })) {
        const path = join(directory, entry.name);
        if (entry.isDirectory()) await scan(path);
        else if (/\.(?:[cm]?js|[cm]?ts)$/u.test(entry.name)) {
          const source = await readFile(path, 'utf8');
          for (const match of source.matchAll(/(?:from\s*|import\s*(?:\(\s*)?|require\s*\(\s*)['"](@beehexa\/[^'"]+)['"]/gu)) {
            const specifier = match[1];
            if (specifier.startsWith('@beehexa/hexasync-workflow-')) throw new Error(`${expected}: wrong-family specifier ${specifier}`);
            if (!specifier.startsWith('@beehexa/workflow-designer-')) continue;
            const resolved = createRequire(path).resolve(specifier);
            if (!resolved.startsWith(consumer + '/')) throw new Error(`${expected}: escaped sibling import ${specifier}`);
            imports.push({ specifier, resolved });
          }
        }
      }
    };
    await scan(join(installed, 'dist'));
    closure.push({ expected, name: actual.name, dependencies: actual.dependencies, peers: actual.peerDependencies ?? {}, imports });
  }
  return { installedVersions, closure };
}

async function main() {
  const output = resolve(process.env.DESIGNER_MOUNT_EVIDENCE ?? join(root, 'qa/designer-mount-examples/evidence'));
  await mkdir(output, { recursive: true });
  const scratch = await mkdtemp(join(tmpdir(), 'designer-mount-installed-'));
  const report = { sourceCommit: (await execute('git', ['rev-parse', 'HEAD'], { cwd: root })).stdout.trim(), sourceSha256: {}, commands: [], archives: [], examples: [], negativeControls: [], scratch, failures: [] };
  report.sourceTree = (await execute('git', ['rev-parse', 'HEAD^{tree}'], { cwd: root })).stdout.trim();
  report.sourceBindingExclusions = ['packages/workflow-designer-vscode/evidence/production-bundle-ownership.json'];
  const run = async (command, args, cwd, expectedFailure = false) => {
    let result;
    try { result = { ...(await execute(command, args, { cwd, maxBuffer: 32 * 1024 * 1024 })), exitCode: 0 }; }
    catch (error) { result = { stdout: error.stdout ?? '', stderr: error.stderr ?? String(error), exitCode: error.code }; }
    const log = `command-${report.commands.length + 1}.log`;
    await writeFile(join(output, log), result.stdout + result.stderr);
    report.commands.push({ command, args, cwd, exitCode: result.exitCode, expectedFailure, log });
    if ((result.exitCode !== 0) !== expectedFailure) throw new Error(`${command} ${args.join(' ')}: unexpected exit ${result.exitCode}; see ${log}`);
    if (command === 'yarn' && args[0] === 'add' && /YN0002|YN0060|YN0086|unmet peer|incorrect peer/iu.test(result.stdout + result.stderr)) throw new Error(`Unmet or incompatible peer warning; see ${log}: ${result.stdout}${result.stderr}`);
    return expectedFailure ? result.stdout + result.stderr : result.stdout;
  };
  let browser;
  try {
    const manifests = new Map();
    report.readmeSources = [];
    for (const directory of (await readdir(join(root, 'packages'))).filter(name => name.startsWith('workflow-designer-')).sort()) {
      const manifest = JSON.parse(await readFile(join(root, 'packages', directory, 'package.json'), 'utf8'));
      manifests.set(manifest.name, { directory, manifest });
      let prose;
      try { prose = await readFile(join(root, 'packages', directory, 'README.md'), 'utf8'); }
      catch (error) { if (error.code !== 'ENOENT') throw error; }
      const failures = qualifyReadmeSource(manifest, prose);
      if (failures.length) throw new Error(failures.join('\n'));
      report.sourceSha256[`packages/${directory}/README.md`] = hash(prose);
      report.sourceSha256[`packages/${directory}/package.json`] = hash(await readFile(join(root, 'packages', directory, 'package.json')));
      report.readmeSources.push({ package: manifest.name, privateExtension: manifest.private === true });
      const sourceControlPath = join(scratch, `${directory}-README.md`);
      await writeFile(sourceControlPath, prose);
      await rm(sourceControlPath);
      let missingProse;
      try { missingProse = await readFile(sourceControlPath, 'utf8'); }
      catch (error) { if (error.code !== 'ENOENT') throw error; }
      const sourceControl = qualifyReadmeSource(manifest, missingProse);
      if (sourceControl.length !== 1 || !sourceControl[0].includes(manifest.name)) throw new Error(`${manifest.name}: missing source negative control did not fail`);
      report.negativeControls.push({ mode: 'missing-source-readme', package: manifest.name, failures: sourceControl });
    }
    const privatePackages = [...manifests.values()].filter(({ manifest }) => manifest.private);
    if (manifests.size !== 12 || privatePackages.length !== 1 || privatePackages[0].manifest.name !== '@beehexa/workflow-designer-vscode') throw new Error('README coverage requires twelve sources, eleven publishable libraries and the one private VS Code extension');
    report.readmeCoverage = { sourcePackages: 12, publishableArchives: 11, privateExtension: 'source only; VSIX lists, staging assertion and unpack gate owned by Story 8.11' };
    const buildOrder = new Set();
    for (const mode of modes) for (const name of await designerBuildPlan(root, `@beehexa/workflow-designer-${mode}`)) buildOrder.add(name);
    for (const name of buildOrder) {
      await run('yarn', ['run', 'build'], join(root, 'packages', manifests.get(name).directory));
      await run('yarn', ['run', 'typecheck'], join(root, 'packages', manifests.get(name).directory));
    }
    const archives = join(scratch, 'artifacts');
    await mkdir(archives);
    // Yarn's normal pack lifecycle builds code, generates licensing and resolves workspace
    // ranges. Qualify its untouched bytes: never repair a manifest in a disposable stage.
    for (const { directory, manifest } of manifests.values()) {
      const archivePath = join(archives, `${directory}.tgz`);
      if (manifest.private) continue; // VSIX prose/staging/archive qualification belongs exclusively to Story 8.11.
      await run('yarn', ['pack', '--out', archivePath], join(root, 'packages', directory));
      const inspection = inspectTarArchive(await readFile(archivePath));
      const files = inspection.files.map(file => file.name);
      const readmeFailures = qualifyReadmeArchive(manifest.name, files);
      if (readmeFailures.length) throw new Error(readmeFailures.join('\n'));
      for (const member of ['LICENSE', 'THIRD-PARTY-NOTICES']) {
        if (!files.includes(`package/${member}`)) throw new Error(`${manifest.name}: ${member} missing inside normal archive`);
        const packedBytes = await run('tar', ['-xOzf', archivePath, `package/${member}`], root);
        if (packedBytes !== await readFile(join(root, 'packages', directory, member), 'utf8')) throw new Error(`${manifest.name}: stale packed ${member}`);
      }
      const extracted = join(scratch, 'licensing', directory);
      await mkdir(extracted, { recursive: true });
      await run('tar', ['-xzf', archivePath, '-C', extracted], root);
      const expected = JSON.parse(await readFile(join(root, 'packages', directory, 'evidence/licensing-ownership.json'), 'utf8'));
      const licensing = await qualifyLicensing({ artifactRoot: join(extracted, 'package'), artifact: manifest.name, expected, commercialText: await readFile(join(root, 'LICENSE-WORKFLOW-DESIGNER')) });
      if (!licensing.pass) throw new Error(licensing.failures.join('\n'));
      await cp(archivePath, join(output, `${directory}.tgz`));
      const prose = await run('tar', ['-xOzf', archivePath, 'package/README.md'], root);
      const sourceProse = await readFile(join(root, 'packages', directory, 'README.md'), 'utf8');
      if (prose !== sourceProse) throw new Error(`${manifest.name}: packed README differs from source`);
      // Remove the actual member from an unpacked normal archive and re-inspect its repacked bytes.
      const controlRoot = join(scratch, 'missing-readme', directory);
      await mkdir(controlRoot, { recursive: true });
      await run('tar', ['-xzf', archivePath, '-C', controlRoot], root);
      await rm(join(controlRoot, 'package/README.md'));
      const controlArchive = join(scratch, `${directory}-missing-readme.tgz`);
      await run('tar', ['-czf', controlArchive, 'package'], controlRoot);
      const archiveControl = qualifyReadmeArchive(manifest.name, inspectTarArchive(await readFile(controlArchive)).files.map(file => file.name));
      if (archiveControl.length !== 1 || !archiveControl[0].includes(manifest.name)) throw new Error(`${manifest.name}: missing archive negative control did not fail`);
      report.negativeControls.push({ mode: 'missing-archive-readme', package: manifest.name, failures: archiveControl });
      for (const match of prose.matchAll(/\[[^\]]*\]\(([^)]+)\)/gu)) {
        const target = match[1].split('#')[0];
        if (!target || /^[a-z][a-z0-9+.-]*:/iu.test(target)) continue;
        const resolved = posix.normalize(posix.join('package', target));
        if (!resolved.startsWith('package/') || !files.includes(resolved)) throw new Error(`${manifest.name}: unreadable packed README navigation ${target}`);
      }
      report.archives.push({ package: manifest.name, version: manifest.version, privateExtension: manifest.private === true, sha256: inspection.sha256, licensing, readme: inspection.files.find(file => file.name === 'package/README.md'), archivePath: join(output, `${directory}.tgz`) });
      report.sourceSha256[`packages/${directory}/README.md`] = hash(await readFile(join(root, 'packages', directory, 'README.md')));
      const tracked = (await execute('git', ['ls-files', `packages/${directory}`], { cwd: root })).stdout.trim().split('\n').filter(Boolean);
      for (const path of tracked.filter(path => !path.endsWith('/evidence/production-bundle-ownership.json'))) report.sourceSha256[path] = hash(await readFile(join(root, path)));
    }
    const require = createRequire(import.meta.url);
    const { chromium } = require(require.resolve('playwright', { paths: [dirname(require.resolve('@vscode/test-web'))] }));
    browser = await chromium.launch({ executablePath: process.env.DESIGNER_PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined, headless: true, args: ['--no-sandbox'] });
    for (const mode of modes) {
      const consumer = join(scratch, mode);
      await mkdir(consumer);
      await cp(join(root, 'examples/workflow-designer', mode), join(consumer, mode), { recursive: true });
      await cp(join(root, 'examples/workflow-designer/shared'), join(consumer, 'shared'), { recursive: true });
      const manifest = JSON.parse(await readFile(join(consumer, mode, 'package.json'), 'utf8'));
      const renderer = `@beehexa/workflow-designer-${mode}`;
      delete manifest.dependencies[renderer];
      manifest.packageManager = JSON.parse(await readFile(join(root, 'package.json'), 'utf8')).packageManager;
      manifest.resolutions = { ...manifest.resolutions, ...Object.fromEntries(['model', 'profile', 'core', mode].map(name => [`@beehexa/workflow-designer-${name}`, `file:${join(archives, `workflow-designer-${name}.tgz`)}`])) };
      manifest.dependencies['@beehexa/workflow-designer-core'] = manifest.resolutions['@beehexa/workflow-designer-core'];
      await writeFile(join(consumer, 'package.json'), JSON.stringify(manifest, null, 2));
      await writeFile(join(consumer, '.yarnrc.yml'), 'nodeLinker: node-modules\nenableScripts: false\nenableImmutableInstalls: false\n');
      await writeFile(join(consumer, 'yarn.lock'), '');
      await run('yarn', ['add', join(archives, `workflow-designer-${mode}.tgz`)], consumer);
      const { installedVersions, closure } = await qualifyInstalledConsumer(consumer, mode);
      const installedManifestPath = join(consumer, 'node_modules', renderer, 'package.json');
      const originalManifest = await readFile(installedManifestPath, 'utf8');
      const qualifyCode = `import { qualifyInstalledConsumer } from ${JSON.stringify(import.meta.url)}; await qualifyInstalledConsumer(process.argv[1], process.argv[2]);`;
      const refuse = async (label, offender) => {
        const diagnostic = await run('node', ['--input-type=module', '-e', qualifyCode, consumer, mode], consumer, true);
        if (!diagnostic.includes(offender)) throw new Error(`${mode}: ${label} did not name ${offender}`);
        report.negativeControls.push({ mode, label, offender, nonzeroExit: true, diagnostic });
      };
      try {
        for (const [label, mutate, offender] of [
          ['wrong resolved family', actual => { actual.name = '@beehexa/hexasync-workflow-' + mode; }, '@beehexa/hexasync-workflow-' + mode],
          ['wrong sibling family', actual => { actual.dependencies['@beehexa/hexasync-workflow-core'] = '^1.0.0'; }, '@beehexa/hexasync-workflow-core'],
          ['workspace residue', actual => { actual.dependencies['@beehexa/workflow-designer-core'] = 'workspace:*'; }, '@beehexa/workflow-designer-core@workspace:*'],
          ...(mode === 'vanilla' ? [['unexpected vanilla peer', actual => { actual.peerDependencies = { vue: '^3.5.0' }; }, 'must declare no peerDependencies']] : []),
        ]) {
          const changed = JSON.parse(originalManifest);
          mutate(changed);
          await writeFile(installedManifestPath, JSON.stringify(changed));
          await refuse(label, offender);
          await writeFile(installedManifestPath, originalManifest);
        }
        const entry = join(consumer, 'node_modules', renderer, 'dist/index.js');
        const bytes = await readFile(entry);
        try {
          await writeFile(entry, Buffer.concat([bytes, Buffer.from("\nimport '@beehexa/hexasync-workflow-core';\n")]));
          await refuse('wrong-family installed import', '@beehexa/hexasync-workflow-core');
        } finally { await writeFile(entry, bytes); }
      } finally { await writeFile(installedManifestPath, originalManifest); }
      if (mode !== 'vanilla') {
        const peerManifest = join(consumer, 'node_modules', mode, 'package.json');
        const peerBytes = await readFile(peerManifest);
        const range = mode === 'vue' ? '^3.5.0' : '^19.0.0';
        try {
          await rm(peerManifest);
          await refuse('missing installed framework peer', `${mode}@${range}`);
          await writeFile(peerManifest, JSON.stringify({ ...JSON.parse(peerBytes), version: '0.0.1' }));
          await refuse('incompatible installed framework peer', `${mode}@0.0.1`);
        } finally { await writeFile(peerManifest, peerBytes); }
      }
      await cp(join(consumer, 'yarn.lock'), join(output, `${mode}-yarn.lock`));
      await cp(join(consumer, 'package.json'), join(output, `${mode}-package.json`));
      const installedFacts = { installWarnings: [], installedVersions, closure };
      await run('npm', ['run', 'typecheck'], consumer);
      await run('npm', ['run', 'build'], consumer);
      const server = createServer(async (request, response) => {
        try {
          const url = new URL(request.url, 'http://localhost');
          const path = resolve(consumer, mode, '.' + (url.pathname === '/' ? '/index.html' : url.pathname));
          if (!path.startsWith(join(consumer, mode) + '/')) { response.writeHead(403).end(); return; }
          response.setHeader('Content-Type', path.endsWith('.js') ? 'text/javascript' : path.endsWith('.css') ? 'text/css' : path.endsWith('.html') ? 'text/html' : 'application/octet-stream');
          response.end(await readFile(path));
        } catch { response.writeHead(404).end(); }
      });
      await new Promise(resolveReady => server.listen(0, '127.0.0.1', resolveReady));
      const url = `http://127.0.0.1:${server.address().port}/`;
      const observe = async screenshot => {
        const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
        const errors = [];
        page.on('pageerror', error => errors.push(error.message));
        page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
        try {
          await page.goto(url);
          const selector = mode === 'vue' ? '.vue-flow__node' : mode === 'react' ? '.react-flow__node' : '[data-hexasync-node-id]';
          await page.locator(selector).first().waitFor({ state: 'visible' });
          await page.waitForFunction(selector => [...document.querySelectorAll(selector)].length === 2, selector);
          const geometry = await page.evaluate(selector => ({ width: innerWidth, height: innerHeight, nodes: [...document.querySelectorAll(selector)].map(element => {
            const box = element.getBoundingClientRect(), style = getComputedStyle(element), transform = new DOMMatrix(style.transform === 'none' ? undefined : style.transform);
            return { label: element.textContent, x: box.x, y: box.y, width: box.width, height: box.height, position: style.position,
              authoredX: style.left !== 'auto' && parseFloat(style.left) !== 0 ? parseFloat(style.left) : transform.e,
              authoredY: style.top !== 'auto' && parseFloat(style.top) !== 0 ? parseFloat(style.top) : transform.f,
              paints: [element, ...element.querySelectorAll('*')].map(child => getComputedStyle(child).backgroundColor) };
          }) }), selector);
          if (screenshot) await page.screenshot({ path: join(output, screenshot), fullPage: true });
          return { geometry, errors, failures: [...qualifyMountGeometry(mode, geometry), ...errors] };
        } finally { await page.close(); }
      };
      try {
        const observed = await observe(`${mode}.png`);
        if (observed.failures.length) throw new Error(observed.failures.join('\n'));
        const shared = await readFile(join(consumer, 'shared/configuration.js'), 'utf8');
        const main = await readFile(join(consumer, mode, 'main.js'), 'utf8');
        const lines = code => code.split('\n').filter(line => line.trim() && !line.trim().startsWith('//')).length;
        const glueLines = lines(shared) + lines(main);
        if (glueLines >= 36) throw new Error(`${mode}: complete glue ${glueLines} lines is not materially shorter than 45`);
        const peerVersions = {};
        for (const name of Object.keys(manifest.dependencies).filter(name => !name.startsWith('@beehexa/'))) peerVersions[name] = JSON.parse(await readFile(join(consumer, 'node_modules', name, 'package.json'), 'utf8')).version;
        report.examples.push({ mode, ...installedFacts, consumer, url, module: manifest.type, peerVersions, declaredDependencies: manifest.dependencies, glueLines, sharedGlueLines: lines(shared), mountGlueLines: lines(main), ...observed, screenshot: `${mode}.png`, emittedSha256: hash(await readFile(join(consumer, mode, 'dist/main.js'))) });
        if (mode !== 'vanilla') {
          const css = mode === 'vue' ? '@vue-flow/core/dist/style.css' : '@xyflow/react/dist/style.css';
          await writeFile(join(consumer, mode, 'main.js'), main.replace(`import '${css}';\n`, ''));
          await run('npm', ['run', 'build'], consumer);
          // esbuild may retain a previous CSS output: remove it, exactly as a clean build would.
          await rm(join(consumer, mode, 'dist/main.css'), { force: true });
          const missing = await observe(`${mode}-missing-css.png`);
          if (!missing.failures.some(failure => failure.includes('required graph stylesheet'))) throw new Error(`${mode}: omitted required CSS did not fail geometry qualification`);
          report.negativeControls.push({ mode, omission: css, ...missing });
          await writeFile(join(consumer, mode, 'main.js'), main);
          await run('npm', ['run', 'build'], consumer);
        }
        await writeFile(join(consumer, mode, 'main.js'), main.replace(`@beehexa/workflow-designer-${mode}`, '@beehexa/nonexistent-renderer'));
        await run('npm', ['run', 'build'], consumer, true);
        report.negativeControls.push({ mode, brokenImportBuildRefused: true });
        await writeFile(join(consumer, mode, 'main.js'), main);
        await run('npm', ['run', 'build'], consumer);
        const { prepareDesignerYamlDocumentImport, defineWorkflowDesign } = await import(pathToFileURL(join(consumer, 'node_modules/@beehexa/workflow-designer-core/dist/index.js')).href);
        if (prepareDesignerYamlDocumentImport(new TextEncoder().encode('schemaVersion: [')).ok) throw new Error('Malformed YAML accepted');
        let refused = false;
        try { defineWorkflowDesign({ schemaVersion: 999, workflowPath: ['my-workflow'], nodes: {}, edges: {} }); } catch { refused = true; }
        if (!refused) throw new Error('Unsupported design version accepted');
        report.negativeControls.push({ mode, malformedYamlRefused: true, unsupportedDesignVersionRefused: true });
        const finalObserved = await observe();
        if (finalObserved.failures.length) throw new Error(finalObserved.failures.join('\n'));
      } finally { await new Promise(resolveClosed => server.close(resolveClosed)); }
    }
    for (const directory of ['shared', ...modes]) for (const file of await readdir(join(root, 'examples/workflow-designer', directory))) {
      const path = `examples/workflow-designer/${directory}/${file}`;
      report.sourceSha256[path] = hash(await readFile(join(root, path)));
    }
    report.sourceSha256['scripts/verify-designer-mount-examples.mjs'] = hash(await readFile(fileURLToPath(import.meta.url)));
    for (const path of ['CHANGELOG.md', '.github/workflows/designer-profile-pipeline.yml', 'test/designerMountExamples.atdd.spec.ts']) report.sourceSha256[path] = hash(await readFile(join(root, path)));
    console.log(`Installed examples passed: ${report.examples.map(item => `${item.mode} ${item.glueLines} glue lines`).join(', ')}; ${report.archives.length} README archives; evidence ${output}`);
  } catch (error) { report.failures.push(error.message); throw error; }
  finally {
    await browser?.close();
    const inputs = (await execute('git', ['ls-files', 'scripts', 'config', 'yarn.lock', 'package.json', 'tsconfig.packages.json', 'LICENSE-WORKFLOW-DESIGNER', 'third-party-sources'], { cwd: root })).stdout.trim().split('\n').filter(Boolean);
    for (const path of inputs) report.sourceSha256[path] = hash(await readFile(join(root, path)));
    await writeFile(join(output, 'proof.json'), JSON.stringify(report, null, 2) + '\n');
    await rm(scratch, { recursive: true, force: true });
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) main().catch(error => { console.error(error); process.exitCode = 1; });
