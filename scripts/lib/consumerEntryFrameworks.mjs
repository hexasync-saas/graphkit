import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { builtinModules } from 'node:module';
import { join, posix } from 'node:path';
import { build } from 'esbuild';
import {
  matchForbiddenPackage,
  packageOfInput,
} from '../../packages/workflow-designer-vscode/scripts/lib/bundleContents.mjs';

/**
 * Story 9.3 (FR100, NFR42) - a consumer entry carries only the rendering framework its consumer asked for.
 *
 * The playground barrel used to import React, React-DOM, Vue and both graph libraries statically, so a Vue
 * application that imported anything from it bundled React too. `profileFolderSession.ts` measured the cost for
 * one consumer (2.26 MiB through the barrel, 271 KB through the subpath); this gate measures it for EVERY public
 * export entry of every public `@beehexa/workflow-designer-*` package, plus a bare Vue and a bare React
 * application that import only their own playground subpath.
 *
 * ⛔ IT MEASURES A REAL BUNDLE, NOT THE SOURCE TEXT. Each entry is bundled by esbuild exactly as a consumer's
 * bundler would (browser, ESM, production, minified) and the framework closure is read from the METAFILE: type-only
 * imports are erased and a transitive re-entry through a barrel is counted, which a grep cannot do. The same
 * `packageOfInput`/`matchForbiddenPackage` rules the extension-host gate uses decide which package an input
 * belongs to, so `react` never matches `react-is` here either.
 *
 * ⛔ THE ARGUED SET IS AN EQUALITY. An entry reaching a framework it did not ask for fails, and so does an argued
 * framework silently disappearing from its entry. Byte counts are recorded evidence, never a cap.
 *
 * Two resolution modes, one measurement:
 * - `workspace` (default, used by the unit suite): `@beehexa/*` resolves to the package's own `src/` through its
 *   `exports` map, so no `dist/` and no build is needed, and a source overlay can plant a regression virtually.
 * - `installed`: plain node resolution from a consumer directory into which locally packed tarballs were
 *   installed, i.e. the shipped `dist/` a buyer actually bundles.
 */

/** The framework runtimes a consumer chooses between. Patterns follow `matchForbiddenPackage`. */
export const FRAMEWORK_RUNTIMES = Object.freeze({
  react: Object.freeze(['react', 'react-dom', 'scheduler', '@xyflow/*']),
  vue: Object.freeze(['vue', '@vue/*', '@vue-flow/*']),
});

/**
 * Every consumer entry that is ARGUED to carry a framework, and which one. Every other public entry must carry
 * none. The playground's `.` is the documented everything entry (all three renderer adapters and the real-fixture
 * runner that projects into all three); `./react`, `./vue` and `./vanilla` are the per-framework entries.
 */
export const ARGUED_ENTRY_FRAMEWORKS = Object.freeze({
  '@beehexa/workflow-designer-playground': Object.freeze(['react', 'vue']),
  '@beehexa/workflow-designer-playground/react': Object.freeze(['react']),
  '@beehexa/workflow-designer-playground/vue': Object.freeze(['vue']),
  '@beehexa/workflow-designer-react': Object.freeze(['react']),
  '@beehexa/workflow-designer-vue': Object.freeze(['vue']),
});

/** A bare application per framework, importing only its framework and its own playground subpath. */
export const BARE_APPLICATIONS = Object.freeze([
  Object.freeze({
    name: 'bare-vue-application',
    frameworks: Object.freeze(['vue']),
    source: [
      "import { createApp, h } from 'vue';",
      "import { createPlaygroundSession, createVuePlaygroundRendererAdapter } from '@beehexa/workflow-designer-playground/vue';",
      'const adapter = createVuePlaygroundRendererAdapter({ props: {} });',
      "createApp({ render: () => h('div', { id: 'designer' }) }).mount('#app');",
      'globalThis.workflowDesigner = { createPlaygroundSession, adapter };',
    ].join('\n'),
  }),
  Object.freeze({
    name: 'bare-react-application',
    frameworks: Object.freeze(['react']),
    source: [
      "import { createElement } from 'react';",
      "import { createRoot } from 'react-dom/client';",
      "import { createPlaygroundSession, createReactPlaygroundRendererAdapter } from '@beehexa/workflow-designer-playground/react';",
      'const adapter = createReactPlaygroundRendererAdapter({});',
      "createRoot(document.getElementById('app')).render(createElement('div', { id: 'designer' }));",
      'globalThis.workflowDesigner = { createPlaygroundSession, adapter };',
    ].join('\n'),
  }),
]);

/** Historical evidence from `profileFolderSession.ts`, recorded beside each measurement; never a cap. */
export const HISTORICAL_BASELINE = Object.freeze({ barrelBytes: 2.26 * 1024 * 1024, subpathBytes: 271 * 1000 });

const SCOPE = '@beehexa/';
const DESIGNER_PREFIX = 'workflow-designer-';
const CODE_TARGET = /\.(?:[cm]?js|jsx)$/u;
const RUNTIME_CONDITIONS = ['import', 'browser', 'default', 'module', 'require', 'node'];
const ENTRY_NAMESPACE = 'consumer-entry';

/** A manifest (overlay first) and its `exports` normalised to a subpath map; a sugar export or `main` is `.`. */
const readManifest = (path, overlay) => {
  const manifest = JSON.parse(overlay.get(path) ?? readFileSync(path, 'utf8'));
  const subpaths = manifest.exports !== undefined && manifest.exports !== null && typeof manifest.exports === 'object'
    && Object.keys(manifest.exports).some((key) => key.startsWith('.'));
  return { manifest, exportsMap: subpaths ? manifest.exports : { '.': manifest.exports ?? manifest.main } };
};

const runtimeTargetOf = (value) => {
  if (typeof value === 'string') return value;
  if (value === null || typeof value !== 'object') return undefined;
  for (const condition of RUNTIME_CONDITIONS) {
    const target = runtimeTargetOf(value[condition]);
    if (target !== undefined) return target;
  }
  return undefined;
};

const frameworkOf = (packageName) => {
  for (const [framework, patterns] of Object.entries(FRAMEWORK_RUNTIMES)) {
    if (matchForbiddenPackage(packageName, patterns) !== null) return framework;
  }
  return null;
};

/** Every public `@beehexa/workflow-designer-*` export entry under `packagesRoot`, sorted by specifier. */
export const listConsumerEntries = (packagesRoot, overlay = new Map()) => {
  if (!existsSync(packagesRoot)) throw new Error(`No package directory at ${packagesRoot}.`);
  const entries = [];
  for (const directory of readdirSync(packagesRoot, { withFileTypes: true })) {
    if (!directory.isDirectory() || !directory.name.startsWith(DESIGNER_PREFIX)) continue;
    const manifestPath = join(packagesRoot, directory.name, 'package.json');
    if (!existsSync(manifestPath)) continue;
    const { manifest, exportsMap } = readManifest(manifestPath, overlay);
    if (manifest.private === true) continue;
    for (const [subpath, value] of Object.entries(exportsMap)) {
      if (subpath.includes('*')) {
        throw new Error(`${manifest.name} exports the pattern ${subpath}; the gate cannot enumerate it.`);
      }
      const target = runtimeTargetOf(value);
      if (target === undefined || !CODE_TARGET.test(target)) continue;
      entries.push({
        entry: subpath === '.' ? manifest.name : `${manifest.name}${subpath.slice(1)}`,
        owner: manifest.name,
      });
    }
  }
  return entries.sort((left, right) => left.entry.localeCompare(right.entry));
};

/** `@beehexa/<name>[/<subpath>]` -> the `src/` file its `exports` target is built from, in this checkout. */
const workspaceSourceOf = (root, specifier, overlay) => {
  const rest = specifier.slice(SCOPE.length);
  const slash = rest.indexOf('/');
  const directory = slash === -1 ? rest : rest.slice(0, slash);
  const subpath = slash === -1 ? '.' : `.${rest.slice(slash)}`;
  const packageRoot = join(root, 'packages', directory);
  const manifestPath = join(packageRoot, 'package.json');
  if (!existsSync(manifestPath)) return undefined;
  const { manifest, exportsMap } = readManifest(manifestPath, overlay);
  const target = runtimeTargetOf(exportsMap[subpath]);
  if (target === undefined) {
    throw new Error(`${specifier} is not exported by ${manifest.name} (${posix.join('packages', directory, 'package.json')}).`);
  }
  const built = /^\.\/dist\/(.+)\.js$/u.exec(target);
  if (built === null) throw new Error(`${specifier} targets ${target}, which is not a ./dist/*.js build output.`);
  for (const extension of ['.ts', '.tsx']) {
    const candidate = join(packageRoot, 'src', `${built[1]}${extension}`);
    if (overlay.has(candidate) || existsSync(candidate)) return candidate;
  }
  throw new Error(`${specifier} targets ${target}, but ${posix.join('packages', directory, 'src', built[1])}.ts(x) does not exist.`);
};

const workspacePlugin = (root, overlay) => ({
  name: 'consumer-entry-workspace-sources',
  setup(pluginBuild) {
    pluginBuild.onResolve({ filter: /^@beehexa\// }, (args) => {
      const path = workspaceSourceOf(root, args.path, overlay);
      return path === undefined
        ? { errors: [{ text: `${args.path} has no package in ${join(root, 'packages')} (imported from ${args.importer}).` }] }
        : { path };
    });
    if (overlay.size === 0) return;
    // esbuild filters are Go regular expressions, which reject JavaScript flags.
    pluginBuild.onLoad({ filter: /\.[cm]?[jt]sx?$/ }, (args) => {
      const contents = overlay.get(args.path);
      if (contents === undefined) return undefined;
      return { contents, loader: args.path.endsWith('x') ? 'tsx' : args.path.endsWith('ts') ? 'ts' : 'js' };
    });
  },
});

const entryPlugin = (root, sources) => ({
  name: 'consumer-entry-virtual-modules',
  setup(pluginBuild) {
    pluginBuild.onResolve({ filter: new RegExp(`^${ENTRY_NAMESPACE}:`) }, (args) => ({
      path: args.path.slice(ENTRY_NAMESPACE.length + 1),
      namespace: ENTRY_NAMESPACE,
    }));
    pluginBuild.onLoad({ filter: /.*/, namespace: ENTRY_NAMESPACE }, (args) => ({
      contents: sources.get(args.path),
      loader: 'js',
      resolveDir: root,
    }));
  },
});

/** The first import chain esbuild recorded from `start` to an input satisfying `isTarget`. */
const chainTo = (inputs, start, isTarget) => {
  const previous = new Map([[start, null]]);
  const queue = [start];
  while (queue.length !== 0) {
    const current = queue.shift();
    if (isTarget(current)) {
      const chain = [];
      for (let step = current; step !== null; step = previous.get(step)) chain.unshift(step);
      return chain;
    }
    for (const edge of inputs[current]?.imports ?? []) {
      if (edge.external || previous.has(edge.path)) continue;
      previous.set(edge.path, current);
      queue.push(edge.path);
    }
  }
  return [];
};

/**
 * Bundle every public consumer entry and/or every bare application, and report which framework runtime each one
 * actually carries, with bytes and the import chain that brought each runtime package in.
 *
 * Node builtins stay external: the MCP server entries are Node code, and a builtin is never a framework.
 *
 * @param {{ root: string, mode?: 'workspace' | 'installed', overlay?: Readonly<Record<string, string>>,
 *   include?: readonly ('exports' | 'applications')[] }} options
 */
export const measureConsumerEntries = async ({
  root, mode = 'workspace', overlay = {}, include = ['exports', 'applications'],
}) => {
  if (mode === 'installed' && Object.keys(overlay).length !== 0) {
    throw new Error('A source overlay applies to the workspace mode only; an installed artifact is measured as shipped.');
  }
  const overlayMap = new Map(Object.entries(overlay).map(([path, contents]) => [join(root, path), contents]));
  const sources = new Map();
  const subjects = [];
  if (include.includes('exports')) {
    const packagesRoot = mode === 'workspace' ? join(root, 'packages') : join(root, 'node_modules', '@beehexa');
    const exportEntries = listConsumerEntries(packagesRoot, overlayMap);
    if (exportEntries.length === 0) throw new Error(`No public @beehexa/workflow-designer-* entry under ${packagesRoot}.`);
    for (const { entry, owner } of exportEntries) {
      const key = `export:${entry}`;
      sources.set(key, `export * from '${entry}';\n`);
      subjects.push({ entry, owner, kind: 'export', key });
    }
  }
  if (include.includes('applications')) {
    for (const application of BARE_APPLICATIONS) {
      const key = `application:${application.name}`;
      sources.set(key, `${application.source}\n`);
      subjects.push({ entry: application.name, owner: null, kind: 'application', key });
    }
  }
  if (subjects.length === 0) throw new Error(`Nothing to measure: include ${JSON.stringify(include)}.`);
  let result;
  try {
    result = await build({
      absWorkingDir: root,
      entryPoints: subjects.map((subject, index) => ({ in: `${ENTRY_NAMESPACE}:${subject.key}`, out: `entry-${index}` })),
      bundle: true,
      write: false,
      metafile: true,
      minify: true,
      format: 'esm',
      platform: 'browser',
      target: 'es2022',
      outdir: 'consumer-entry-measurement',
      external: ['node:*', ...builtinModules],
      logLevel: 'silent',
      define: { 'process.env.NODE_ENV': '"production"' },
      plugins: [entryPlugin(root, sources), ...(mode === 'workspace' ? [workspacePlugin(root, overlayMap)] : [])],
    });
  } catch (error) {
    const details = (error.errors ?? []).map((item) => `${item.text}${item.location ? ` (${item.location.file})` : ''}`);
    throw new Error(`The consumer-entry measurement build failed:\n${details.join('\n') || error.message}`, { cause: error });
  }

  const { inputs, outputs } = result.metafile;
  const outputsByEntry = new Map(Object.entries(outputs)
    .filter(([, output]) => output.entryPoint !== undefined)
    .map(([, output]) => [output.entryPoint, output]));
  const measurements = subjects.map((subject) => {
    const entryInput = `${ENTRY_NAMESPACE}:${subject.key}`;
    const output = outputsByEntry.get(entryInput);
    if (output === undefined) throw new Error(`esbuild emitted no output for ${subject.entry}.`);
    const packages = new Map();
    for (const [input, contribution] of Object.entries(output.inputs)) {
      const packageName = packageOfInput(input);
      const framework = frameworkOf(packageName);
      if (framework === null) continue;
      const known = packages.get(packageName) ?? { packageName, framework, inputCount: 0, bytes: 0 };
      known.inputCount += 1;
      known.bytes += contribution.bytesInOutput;
      packages.set(packageName, known);
    }
    const runtimePackages = [...packages.values()]
      .sort((left, right) => left.packageName.localeCompare(right.packageName))
      .map((runtime) => Object.freeze({
        ...runtime,
        chain: Object.freeze(chainTo(inputs, entryInput, (input) => packageOfInput(input) === runtime.packageName)),
      }));
    return Object.freeze({
      entry: subject.entry,
      owner: subject.owner,
      kind: subject.kind,
      bytes: output.bytes,
      frameworks: Object.freeze([...new Set(runtimePackages.map((runtime) => runtime.framework))].sort()),
      runtimePackages: Object.freeze(runtimePackages),
    });
  });
  return Object.freeze({ mode, root, measurements: Object.freeze(measurements) });
};

/** The argued framework set of one measured subject. */
export const arguedFrameworksOf = (measurement, argued = ARGUED_ENTRY_FRAMEWORKS) => {
  if (measurement.kind === 'application') {
    return [...BARE_APPLICATIONS.find((application) => application.name === measurement.entry).frameworks];
  }
  return [...(argued[measurement.entry] ?? [])];
};

/**
 * Every way the measurement departs from the argued set, as messages naming the entry, its owner, the runtime
 * and the resolved import chain. Empty means the gate passes.
 */
export const consumerEntryFrameworkViolations = (report, argued = ARGUED_ENTRY_FRAMEWORKS) => {
  const violations = [];
  const measured = new Set(report.measurements.map((measurement) => measurement.entry));
  const exportsMeasured = report.measurements.some((measurement) => measurement.kind === 'export');
  for (const entry of exportsMeasured ? Object.keys(argued) : []) {
    if (!measured.has(entry)) violations.push(`${entry} is argued to carry a framework but is not a public consumer entry.`);
  }
  for (const measurement of report.measurements) {
    const expected = arguedFrameworksOf(measurement, argued);
    const subject = measurement.owner === null ? measurement.entry : `${measurement.entry} (owner ${measurement.owner})`;
    for (const runtime of measurement.runtimePackages) {
      if (expected.includes(runtime.framework)) continue;
      violations.push(
        `${subject} pulls the ${runtime.framework} runtime ${runtime.packageName} it did not ask for, `
        + `via ${runtime.chain.join(' -> ')}`,
      );
    }
    for (const framework of expected) {
      if (!measurement.frameworks.includes(framework)) {
        violations.push(`${subject} no longer carries its argued ${framework} runtime.`);
      }
    }
  }
  return violations;
};
