import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { dirname, join, relative, sep } from 'node:path';
import { access, cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { measureMcpTree } from './lib/mcpTreeSize.mjs';
import {
  assertBundleBytesOnDisk,
  bundleContentsOverrunMessage,
  checkBundleContents,
  inspectBundleOutput,
} from './lib/bundleContents.mjs';
import {
  BROWSER_BUILD_TARGET,
  checkBrowserTargetApis,
} from '../../../scripts/lib/browserTargetApis.mjs';
import { deriveShippedSetFromGraphs } from '../../../scripts/lib/shippedSet.mjs';
import { generateLicensing, qualifyLicensing, regularFiles } from '../../../scripts/lib/artifactLicensing.mjs';
import { unusableVsixFile } from './lib/productionOwnership.mjs';

const packageRoot = fileURLToPath(new URL('../', import.meta.url));
const yarn = process.platform === 'win32' ? 'yarn.cmd' : 'yarn';


await rm(new URL('../dist/', import.meta.url), { recursive: true, force: true });
execFileSync(yarn, ['tsc', '-p', 'tsconfig.build.json', '--emitDeclarationOnly'], {
  cwd: packageRoot,
  stdio: 'inherit',
});

/**
 * ⛔ THE ESM BUNDLE NEEDS A `require`, and that is a measured fact rather than boilerplate.
 *
 * `@modelcontextprotocol/sdk`'s dependency tree still contains CommonJS that calls `require('process')`
 * at runtime. Bundled to ESM, esbuild replaces those with a shim that throws
 * *"Dynamic require of \"process\" is not supported"* — which surfaced in a real 1.74 extension host as
 * `DESIGNER_MCP_COMMAND_PACKAGE_FAILED` from both MCP commands, i.e. the staged package loading and
 * then dying. Defining a module-scoped `require` from `import.meta.url` is the documented answer and
 * keeps the resolution relative to the STAGED file, not to the workspace.
 */
const mcpEsmBanner = {
  js: "import { createRequire as __bwdCreateRequire } from 'node:module';\n"
    + 'const require = __bwdCreateRequire(import.meta.url);\n',
};

const shared = {
  bundle: true,
  sourcemap: false,
  minify: true,
  external: ['vscode'],
  logLevel: 'info',
  metafile: true,
  /**
   * ⛔ THE METAFILE'S KEYS ARE RELATIVE TO THIS DIRECTORY, which is why it is pinned rather than
   * left as whatever `cwd` the caller happened to have. `scripts/lib/bundleContents.mjs` looks the
   * two entry bundles up by the literal keys `dist/extension.node.js` and `dist/extension.browser.js`,
   * and a build run from the repository root would key them as
   * `packages/workflow-designer-vscode/dist/...` — the gate would then throw "no such output"
   * rather than measure, which is a louder failure than a silent pass but still the wrong one.
   */
  absWorkingDir: packageRoot,
};
/**
 * ⛔ CLEARED FIRST, like `assets/intellisense` below. A stale `app.js` from an earlier build is a
 * file the child would happily serve and no gate would measure.
 */
await rm(new URL('../assets/playground/', import.meta.url), { recursive: true, force: true });
await mkdir(new URL('../assets/playground/', import.meta.url), { recursive: true });

const productionBundles = await Promise.all([
  build({
    ...shared,
    entryPoints: [fileURLToPath(new URL('../src/index.ts', import.meta.url))],
    outfile: fileURLToPath(new URL('../dist/index.js', import.meta.url)),
    format: 'cjs',
    platform: 'node',
    target: 'node16',
  }),
  build({
    ...shared,
    entryPoints: [fileURLToPath(new URL('../src/extension.node.ts', import.meta.url))],
    outfile: fileURLToPath(new URL('../dist/extension.node.js', import.meta.url)),
    // Keep the private Node port owner off the activation file's parse/evaluation path.
    external: [...shared.external, './nodePorts.node.js'],
    format: 'cjs',
    platform: 'node',
    target: 'node16',
    // AD-38 §2's bundle content gate reads this; see below.
    metafile: true,
  }),
  // The playground bridge CHILD, bundled on its own because it runs in its own process, outside the
  // extension host. `external: ['vscode']` is inherited but means nothing here: this entry imports no
  // editor API at all, and `scripts/verify-packaged-node.mjs` starts it straight out of the VSIX.
  build({
    ...shared,
    entryPoints: [fileURLToPath(new URL('../src/playgroundBridgeServer.node.ts', import.meta.url))],
    outfile: fileURLToPath(new URL('../dist/playground-bridge-server.cjs', import.meta.url)),
    format: 'cjs',
    platform: 'node',
    target: 'node16',
  }),
  build({
    ...shared,
    entryPoints: [fileURLToPath(new URL('../src/extension.browser.ts', import.meta.url))],
    outfile: fileURLToPath(new URL('../dist/extension.browser.js', import.meta.url)),
    format: 'cjs',
    platform: 'browser',
    target: [BROWSER_BUILD_TARGET],
    // AD-38 §2's bundle content gate reads this; see below.
    metafile: true,
  }),
  /**
   * The MCP server, staged INSIDE the VSIX as its own ESM module tree (Story 4.6).
   *
   * ⛔ ESM, AND SEPARATELY, and both halves are load-bearing. `@beehexa/workflow-designer-mcp` cannot
   * be inlined into `extension.node.js` at all: that entry is `format: 'cjs'` and
   * `clientRegistration.ts:142` has a TOP-LEVEL await, which esbuild rejects for CJS output. But the
   * extension never inlines it — `mcpBridge.node.ts` loads it with a runtime `await import(variable)`
   * — so the only thing missing was a copy on disk. Bundled as ESM the top-level await is legal, and
   * dynamic `import()` of ESM from CJS works on every host in the `engines` range.
   *
   * ⛔ THE LAYOUT MIRRORS THE PACKAGE'S OWN, `dist/mcp/dist/*.js` beside `dist/mcp/package.json`, so
   * that `new URL('../package.json', import.meta.url)` (`clientRegistration.ts:143`,
   * `workflow-designer-mcp/src/index.ts:47`) and `new URL('../dist/stdio.js', import.meta.url)`
   * (`resolveWorkflowDesignerMcpStdioEntrypoint`) both land on staged files WITHOUT either
   * expression changing.
   *
   * ⛔ FULLY BUNDLED, so nothing is fetched at runtime: `@modelcontextprotocol/sdk` and `smol-toml`
   * are inlined here rather than declared as a dependency the packaged host would have to install.
   */
  build({
    ...shared,
    entryPoints: [fileURLToPath(new URL('../../workflow-designer-mcp/src/index.ts', import.meta.url))],
    outfile: fileURLToPath(new URL('../dist/mcp/dist/index.js', import.meta.url)),
    format: 'esm',
    platform: 'node',
    target: 'node20',
    banner: mcpEsmBanner,
  }),
  build({
    ...shared,
    entryPoints: [fileURLToPath(new URL('../../workflow-designer-mcp/src/stdio.ts', import.meta.url))],
    outfile: fileURLToPath(new URL('../dist/mcp/dist/stdio.js', import.meta.url)),
    format: 'esm',
    platform: 'node',
    target: 'node20',
    banner: mcpEsmBanner,
  }),
  /**
   * THE PLAYGROUND WEB APP (Story 4.2 v2) — the SEVENTH entry, and deliberately NOT a `dist/` one.
   *
   * The app is a separate browser realm served from disk. Its actual metafile must
   * exclude framework barrels; its raw bytes are diagnostic, not an ownership rule.
   */
  build({
    ...shared,
    entryPoints: [fileURLToPath(new URL('../src/playgroundApp/index.ts', import.meta.url))],
    outfile: fileURLToPath(new URL('../assets/playground/app.js', import.meta.url)),
    format: 'iife',
    platform: 'browser',
    target: [BROWSER_BUILD_TARGET],
    metafile: true,
  }),
  // The EIGHTH entry owns all deferred Node-host policy state together, beside the host entry.
  build({
    ...shared,
    entryPoints: [fileURLToPath(new URL('../src/nodePorts.node.ts', import.meta.url))],
    outfile: fileURLToPath(new URL('../dist/nodePorts.node.js', import.meta.url)),
    format: 'cjs',
    platform: 'node',
    target: 'node16',
    define: { 'import.meta.url': '__bwdModuleUrl' },
    banner: { js: "const __bwdModuleUrl = require('node:url').pathToFileURL(__filename).href;" },
  }),
  // The real authoring application is a separate, authenticated bridge asset.
  build({
    ...shared,
    entryPoints: [fileURLToPath(new URL('../../workflow-designer-playground/src/application.ts', import.meta.url))],
    outfile: fileURLToPath(new URL('../assets/playground/application.js', import.meta.url)),
    format: 'esm',
    platform: 'browser',
    target: [BROWSER_BUILD_TARGET],
  }),
]);
const [, nodeBundle, , browserBundle, , , playgroundAppBundle, nodePortsBundle] = productionBundles;

/**
 * AD-38 §2's emitted BUNDLE CONTENT GATE — incorrect ownership fails the build.
 *
 * ⛔ IT RUNS HERE RATHER THAN IN A HOST SMOKE because here is the only place that runs on every pull
 * request (`.github/workflows/pr-checks.yml` → `release:gate` → `package:vsix` → this script) and
 * the only place that holds the metafile. A framework that came back would otherwise be visible
 * solely as a slower cold activation on a hand-invoked smoke.
 *
 * ⚠️ The two metafiles are MERGED rather than checked one at a time, because each build emits only
 * its own output and the gate is stated over both entry bundles at once.
 */
const bundleGate = checkBundleContents({
  outputs: {
    ...nodeBundle.metafile.outputs,
    ...browserBundle.metafile.outputs,
    ...nodePortsBundle.metafile.outputs,
  },
}, {
  outputs: ['dist/extension.node.js', 'dist/extension.browser.js', 'dist/nodePorts.node.js'],
});
bundleGate.failures.push(...await assertBundleBytesOnDisk(
  new URL('../', import.meta.url),
  bundleGate.inspected,
));
if (bundleGate.failures.length !== 0) {
  throw new Error(`The extension bundles violate package ownership:\n- ${bundleGate.failures.join('\n- ')}`);
}
for (const inspected of bundleGate.inspected) {
  console.log(
    `Bundle ${inspected.output}: ${inspected.bytes} B, `
    + `${inspected.inputCount} inputs, ${inspected.offenders.length} banned framework packages.`,
  );
}

/**
 * THE PLAYGROUND APP'S OWN CONTENT GATE, and the document beside it.
 *
 * The application has its own output and framework-content check.
 * Artifact bytes remain observations; they do not prove dependency correctness.
 */
const playgroundAppOutput = 'assets/playground/app.js';
const playgroundAppInspected = inspectBundleOutput(
  playgroundAppBundle.metafile,
  playgroundAppOutput,
);
if (playgroundAppInspected.offenders.length !== 0) {
  throw new Error(bundleContentsOverrunMessage(playgroundAppInspected));
}
await cp(
  new URL('../src/playgroundApp/index.html', import.meta.url),
  new URL('../assets/playground/index.html', import.meta.url),
);
for (const asset of ['application.html', 'application.css']) {
  await cp(new URL(`../../workflow-designer-playground/dist/${asset}`, import.meta.url),
    new URL(`../assets/playground/${asset}`, import.meta.url));
}
console.log(
  `Bundle ${playgroundAppOutput}: ${playgroundAppInspected.bytes} B, `
  + `${playgroundAppInspected.inputCount} inputs, `
  + `${playgroundAppInspected.offenders.length} banned framework packages.`,
);
/**
 * THE BROWSER TARGET API GATE — the floor, asserted rather than declared.
 *
 * ⛔ IT RUNS OVER BOTH DEDICATED BROWSER OUTPUTS through the repository-owned policy that also gates
 * the root outputs. esbuild's `target` lowers SYNTAX and nothing else, so a
 * `Promise.withResolvers` (Chrome 119) in a `chrome102` bundle is not a build error, not a type
 * error and not a unit-test failure — vitest runs on Node 22, where the built-in exists. It is a
 * `TypeError` on a floor-era web host and nowhere else. Five such call sites survived in
 * browser-reachable IndexedDB code until 2026-10-04, unreachable by import luck rather than by any
 * rule; this is the rule. See `scripts/lib/browserTargetApis.mjs`.
 */
const browserApiGate = await checkBrowserTargetApis([
  { metafile: browserBundle.metafile, output: 'dist/extension.browser.js' },
  { metafile: playgroundAppBundle.metafile, output: playgroundAppOutput },
  { metafile: productionBundles[8].metafile, output: 'assets/playground/application.js' },
], { packageRoot: new URL('../', import.meta.url) });
if (browserApiGate.failures.length !== 0) {
  throw new Error(`A browser bundle is above its declared target:\n- ${browserApiGate.failures.join('\n- ')}`);
}
for (const inspected of browserApiGate.inspected) {
  console.log(
    `Browser target ${inspected.output}: clean at ${inspected.target}`
    + `${inspected.advisories.length === 0 ? '.' : `, ${inspected.advisories.length} ambiguous name`
      + `${inspected.advisories.length === 1 ? '' : 's'} reported (not failed): `
      + `${inspected.advisories.map(hit => `${hit.id}? ${hit.input}:${hit.line}`).join('; ')}.`}`,
  );
}

/**
 * ⛔ AND THE ABSENCE, STATED FROM THE OTHER SIDE. The two entry bundles must not carry the app
 * either — a `src/playgroundApp/` input in one of their metafiles means an entry point imported it,
 * which is the exact mistake `test/webHostPurity.spec.ts` guards at source level and this catches
 * through a barrel.
 */
for (const [name, metafile] of [
  ['extension.node', nodeBundle.metafile],
  ['extension.browser', browserBundle.metafile],
  ['nodePorts.node', nodePortsBundle.metafile],
]) {
  const leaked = Object.keys(metafile.outputs).flatMap(output =>
    Object.keys(metafile.outputs[output].inputs ?? {}).filter(input => input.includes('src/playgroundApp/')));
  if (leaked.length !== 0) {
    throw new Error(
      `dist/${name}.js carries the playground web app (${leaked.join(', ')}). `
      + 'The app is served from disk and must never be an input to an extension-host entry.',
    );
  }
}

// The private Node application advertises only entries present in the VSIX, not npm-only types or CLI.
const mcpManifest = JSON.parse(await readFile(new URL('../../workflow-designer-mcp/package.json', import.meta.url), 'utf8'));
await writeFile(new URL('../dist/mcp/package.json', import.meta.url), `${JSON.stringify({
  name: mcpManifest.name,
  version: mcpManifest.version,
  description: mcpManifest.description,
  private: true,
  type: 'module',
  license: mcpManifest.license,
  engines: mcpManifest.engines,
  main: './dist/index.js',
  exports: { '.': './dist/index.js' },
  bin: { 'beehexa-workflow-designer-mcp': './dist/stdio.js' },
}, null, 2)}\n`);
await cp(new URL('../../workflow-designer-mcp/LICENSE', import.meta.url), new URL('../dist/mcp/LICENSE', import.meta.url));
await cp(new URL('../../workflow-designer-mcp/release-cohort.json', import.meta.url), new URL('../dist/mcp/release-cohort.json', import.meta.url));

// require.resolve runs relative to the emitted MCP entry. Static bundling cannot see the eval worker.
const coreManifestUrl = new URL('../../workflow-designer-core/package.json', import.meta.url);
const coreManifest = JSON.parse(await readFile(coreManifestUrl, 'utf8'));
const coreRequire = createRequire(coreManifestUrl);
const jsonataManifestPath = coreRequire.resolve('jsonata/package.json');
const jsonataManifest = JSON.parse(await readFile(jsonataManifestPath, 'utf8'));
if (jsonataManifest.version !== coreManifest.dependencies.jsonata || jsonataManifest.version !== '2.2.2') {
  throw new Error('The staged worker must use Core-owned JSONata 2.2.2.');
}
const jsonataRoot = dirname(jsonataManifestPath);
const jsonataEntry = relative(jsonataRoot, coreRequire.resolve('jsonata'));
if (jsonataEntry.startsWith('..') || jsonataEntry.includes(sep)) {
  throw new Error(`Unexpected JSONata Node entry: ${jsonataEntry}`);
}
await rm(new URL('../dist/mcp/node_modules/', import.meta.url), { recursive: true, force: true });
const jsonataRuntime = new URL('../dist/node_modules/jsonata/', import.meta.url);
await mkdir(jsonataRuntime, { recursive: true });
const dynamicFiles = [];
for (const name of ['package.json', jsonataEntry, jsonataManifest.typings, 'LICENSE']) {
  const target = new URL(name, jsonataRuntime);
  if (name === 'package.json') {
    const runtimeManifest = { ...jsonataManifest };
    delete runtimeManifest.scripts;
    delete runtimeManifest.devDependencies;
    delete runtimeManifest.typings;
    await writeFile(target, `${JSON.stringify(runtimeManifest, null, 2)}\n`);
  } else {
    await cp(join(jsonataRoot, name), target);
  }
  const bytes = await readFile(target);
  dynamicFiles.push({
    path: `dist/node_modules/jsonata/${name}`,
    bytes: bytes.byteLength,
    sha256: createHash('sha256').update(bytes).digest('hex'),
  });
}
const productionGraphs = [];
for (const [index, role] of ['package-node', 'extension-node', 'bridge-node', 'extension-browser', 'mcp-api-node', 'mcp-stdio-node', 'playground-browser', 'extension-node-ports', 'authoring-browser'].entries()) {
  productionGraphs.push({ role, metafile: productionBundles[index].metafile });
}
const dynamicLicensingDependencies = [{
  name: jsonataManifest.name, version: jsonataManifest.version, dir: jsonataRoot,
  entry: `dist/node_modules/jsonata/${jsonataEntry}`, files: dynamicFiles.map(file => file.path),
}];
const sourceRoot = fileURLToPath(new URL('../../../', import.meta.url));
const allShipped = deriveShippedSetFromGraphs(productionGraphs, {
  workingDirectory: packageRoot, dynamicDependencies: dynamicLicensingDependencies,
});
const licensing = await generateLicensing({
  artifactRoot: packageRoot, artifact: '@beehexa/workflow-designer-vscode',
  shipped: allShipped.shipped, sourceRoot,
});
const mcpShipped = deriveShippedSetFromGraphs(productionGraphs.filter(graph => graph.role.startsWith('mcp-')), {
  workingDirectory: packageRoot, dynamicDependencies: dynamicLicensingDependencies,
});
const mcpLicensing = await generateLicensing({
  artifactRoot: join(packageRoot, 'dist/mcp'), artifact: mcpManifest.name,
  shipped: mcpShipped.shipped, sourceRoot,
});
for (const required of ['dist/mcp/dist/index.js', 'dist/mcp/dist/stdio.js', 'dist/mcp/package.json']) {
  try {
    await access(new URL(`../${required}`, import.meta.url));
  } catch {
    throw new Error(`The MCP server was not staged: ${required} is missing.`);
  }
}

const mcpTree = await measureMcpTree(new URL('../dist/mcp/', import.meta.url));
console.log(
  `Staged MCP tree: ${mcpTree.fileCount} files, ${mcpTree.compressedBytes} B compressed / `
  + `${mcpTree.unpackedBytes} B unpacked.`,
);

// The logo and licence are package-owned assets committed under this package, so the
// VSIX never reaches outside its own directory at build time. The logo has one generator
// as its source definition, checked here so a hand edit cannot drift.
execFileSync(process.execPath, [
  fileURLToPath(new URL('./generate-icon.mjs', import.meta.url)),
  '--check',
], { cwd: packageRoot, stdio: 'inherit' });

/**
 * ⛔ THE INTELLISENSE SCHEMAS ARE GENERATED, AND THIS IS THE GATE THAT SAYS SO (Story 4.5).
 *
 * `generate-schemas.mjs` emits `designer-profile.schema.json` and `sample-workflow.schema.json`
 * from `DESIGNER_PROFILE_JSON_SCHEMA` — the same constant the MCP server serves at
 * `bwd://schema/designer-profile`. `--check` fails the build when a committed file differs from
 * what the generator produces, so a hand edit is a build failure rather than a schema that drifts
 * from the compiler and reports FALSE DIAGNOSTICS ON VALID FILES. Run alongside the icon check for
 * exactly the same reason: one generator is the source definition, and a hand edit cannot drift.
 */
const intellisenseGenerator = new URL(
  '../../workflow-designer-intellisense/scripts/generate-schemas.mjs',
  import.meta.url,
);
execFileSync(process.execPath, [fileURLToPath(intellisenseGenerator), '--check'], {
  cwd: packageRoot,
  stdio: 'inherit',
});

/**
 * STAGED, NOT COMMITTED TWICE. The generated originals live in the IntelliSense package; this copy
 * puts them where `package.json:files` allows them into the VSIX and where
 * `intellisenseCommands.ts` reads them at runtime, under `context.extensionUri`.
 */
const intellisenseAssets = new URL('../assets/intellisense/', import.meta.url);
await rm(intellisenseAssets, { recursive: true, force: true });
await cp(
  new URL('../../workflow-designer-intellisense/assets/intellisense/', import.meta.url),
  intellisenseAssets,
  { recursive: true },
);

// The extension includes the independently installable toolkit, with no runtime downloads.
const toolkitRoot = new URL('../../workflow-designer-ai-toolkit/', import.meta.url);
const toolkitDestination = new URL('../dist/ai-toolkit/', import.meta.url);
await mkdir(toolkitDestination, { recursive: true });
for (const asset of ['dist', 'skills', 'package.json', '.claude-plugin', '.codex-plugin', '.cursor-plugin',
  '.mcp.json', 'plugin.json', 'gemini-extension.json', 'openclaw.plugin.json', 'README.md', 'CHANGELOG.md',
  'LICENSE', 'THIRD-PARTY-NOTICES']) {
  await cp(new URL(asset, toolkitRoot), new URL(asset, toolkitDestination), { recursive: true });
}

await access(new URL('../LICENSE', import.meta.url));
await mkdir(new URL('../evidence/', import.meta.url), { recursive: true });

/**
 * The VSIX is packaged from a STAGING directory, not from the package root.
 *
 * ⚠️ Two naming rules collide on this one package and neither bends. Every workspace member must be a
 * scoped `@beehexa/*` npm package — `test/workflowPackageRelease.atdd.spec.ts` asserts it over every
 * directory under `packages/`, and the release workflow bumps and publishes by that scope, so an
 * unscoped member is silently skipped by the version bump and then fails its own cohort check. But a
 * VS Code extension id is `publisher.name`, and vsce rejects a scoped `name` outright
 * ("Invalid extension name"). So the manifest is scoped, and the scope is stripped exactly once,
 * here, to produce the extension manifest that ships: `beehexa-corp.workflow-designer-vscode`.
 */
const staging = new URL('../vsix-staging/', import.meta.url);
await rm(staging, { recursive: true, force: true });
await mkdir(staging, { recursive: true });

const manifest = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));
const { exports: _exports, types: _types, scripts: _scripts, publishConfig: _publishConfig,
  dependencies: _dependencies, devDependencies: _devDependencies, ...vsixManifest } = manifest;
vsixManifest.name = manifest.name.replace(/^@[^/]+\//, '');
vsixManifest.license = 'SEE LICENSE IN LICENSE.txt';
vsixManifest.files = manifest.files
  .filter(file => licensing.sources.length !== 0 || !['SOURCE-AVAILABILITY', 'third-party-sources/**'].includes(file))
  .map(file => file === 'LICENSE' ? 'LICENSE.txt' : file);
await writeFile(
  new URL('package.json', staging),
  `${JSON.stringify(vsixManifest, null, 2)}\n`,
  'utf8',
);
for (const asset of ['dist', 'images', 'assets', 'LICENSE', 'README.md', 'CHANGELOG.md', ...licensing.assets]) {
  const destination = asset === 'LICENSE' ? 'LICENSE.txt' : asset;
  await cp(new URL(`../${asset}`, import.meta.url), new URL(destination, staging), { recursive: true });
}
// Trim only the staged artifact; declarations remain available for workspace/library builds.
for (const path of await regularFiles(fileURLToPath(staging))) {
  if (unusableVsixFile(path)) await rm(new URL(path, staging));
}

/**
 * ⛔ ASSERTED AFTER STAGING, not inferred from the copy above. `package.json:files` survives the
 * manifest rewrite and vsce honours it, so anything outside its current inclusion list is dropped
 * SILENTLY at packaging time. Required files are checked individually and the complete ownership-
 * derived set is compared below: neither a missing runtime nor an unknown addition is accepted.
 */
for (const required of [
  'README.md',
  'CHANGELOG.md',
  'LICENSE.txt',
  'THIRD-PARTY-NOTICES',
  'dist/mcp/LICENSE',
  'dist/mcp/THIRD-PARTY-NOTICES',
  ...licensing.sources.flatMap(source => ['SOURCE-AVAILABILITY', source.archive]),
  ...mcpLicensing.sources.flatMap(source => ['dist/mcp/SOURCE-AVAILABILITY', `dist/mcp/${source.archive}`]),
  'dist/mcp/dist/index.js',
  'dist/mcp/dist/stdio.js',
  'dist/mcp/package.json',
  'dist/extension.node.js',
  'dist/nodePorts.node.js',
  'dist/extension.browser.js',
  'dist/playground-bridge-server.cjs',
  'assets/release-cohort.json',
  // ⛔ Story 4.5 / AC-5. `package.json:files` survives the manifest rewrite and vsce honours it, so
  // a schema asset outside the allowlist is dropped SILENTLY — and the command would then fail at
  // runtime, in a packaged host, with a read error nobody can reproduce from the repository.
  'assets/intellisense/designer-profile.schema.json',
  'assets/intellisense/sample-workflow.schema.json',
  // ⛔ Story 4.2 v2 / AC-1. `package.json:files` gained `assets/playground` in the same change; vsce
  // honours `files` after the manifest rewrite, so without the entry the whole app would be dropped
  // SILENTLY and the bridge would serve its no-bundle fallback document to every user.
  'assets/playground/index.html',
  'assets/playground/app.js',
  'assets/playground/application.html',
  'assets/playground/application.js',
  'assets/playground/application.css',
]) {
  try {
    await access(new URL(required, staging));
  } catch {
    throw new Error(`The VSIX staging directory is missing ${required}.`);
  }
}
const stagedLicensing = await qualifyLicensing({
  artifactRoot: fileURLToPath(staging), artifact: 'beehexa-corp.workflow-designer-vscode',
  expected: licensing, commercialText: await readFile(new URL('../LICENSE', import.meta.url)),
  licenseFile: 'LICENSE.txt',
});
if (!stagedLicensing.pass) throw new Error(stagedLicensing.failures.join('\n'));
