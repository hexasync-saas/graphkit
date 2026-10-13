import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const packageRoot = new URL('../', import.meta.url);
const repositoryRoot = new URL('../../../', import.meta.url);
/**
 * Every component key in the BOM, in the order `src/releaseCohort.ts` declares them.
 *
 * ⛔ `compiler` stays bound to `workflow-designer-core` — that is where `profileCompiler.ts` lives —
 * and the `core` key is bound to `@beehexa/workflow-designer-model`, the framework-neutral contracts
 * package every other cohort member depends on and which appeared in no BOM entry before Story 4.6.
 * Aliasing `core` to the same package as `compiler` would add a key that can never independently
 * drift, which is not a cohort entry at all.
 */
const manifests = Object.freeze({
  profile: 'packages/workflow-designer-profile/package.json',
  compiler: 'packages/workflow-designer-core/package.json',
  core: 'packages/workflow-designer-model/package.json',
  rendererVue: 'packages/workflow-designer-vue/package.json',
  rendererReact: 'packages/workflow-designer-react/package.json',
  rendererVanilla: 'packages/workflow-designer-vanilla/package.json',
  docs: 'packages/workflow-designer-docs/package.json',
  mcp: 'packages/workflow-designer-mcp/package.json',
  intellisense: 'packages/workflow-designer-intellisense/package.json',
  playground: 'packages/workflow-designer-playground/package.json',
  extension: 'packages/workflow-designer-vscode/package.json',
});


/**
 * The packages whose public `*_PACKAGE_VERSION` constant this generator OWNS.
 *
 * ⛔ A LITERAL, not a manifest read. `readOwnedProtocolVersionConstant` below matches only
 * `export const NAME = '…' as const;`, and a manifest-derived constant (the shape
 * `workflow-designer-mcp/src/index.ts:58` uses) would need a `readFileSync` in every browser-safe
 * renderer package, which `test/webHostPurity.spec.ts` refuses. Generating the literal keeps the web
 * guard clean, keeps ONE generator, and turns staleness into a build failure.
 *
 * `extension` is absent because a packaged host reads its own manifest version at activation, and
 * `parityCorpus` is a digest rather than a package.
 */
const versionConstants = Object.freeze({
  profile: ['packages/workflow-designer-profile', 'HEXASYNC_WORKFLOW_PROFILE_PACKAGE_VERSION'],
  compiler: ['packages/workflow-designer-core', 'HEXASYNC_WORKFLOW_CORE_PACKAGE_VERSION'],
  core: ['packages/workflow-designer-model', 'HEXASYNC_WORKFLOW_MODEL_PACKAGE_VERSION'],
  rendererVue: ['packages/workflow-designer-vue', 'HEXASYNC_WORKFLOW_VUE_PACKAGE_VERSION'],
  rendererReact: ['packages/workflow-designer-react', 'HEXASYNC_WORKFLOW_REACT_PACKAGE_VERSION'],
  rendererVanilla: ['packages/workflow-designer-vanilla', 'HEXASYNC_WORKFLOW_VANILLA_PACKAGE_VERSION'],
  docs: ['packages/workflow-designer-docs', 'WORKFLOW_DESIGNER_DOCS_PACKAGE_VERSION'],
  mcp: ['packages/workflow-designer-mcp', 'WORKFLOW_DESIGNER_MCP_PACKAGE_VERSION'],
  // ⛔ Story 4.5 replaced the `0.0.0-unreleased` SENTINEL with this pair — a manifest read plus a
  // generated leaf constant — and nothing else here changed, exactly as the sentinel's docstring
  // specified. `actualReleaseCohort.ts` now reads it through the package's own `./packageVersion`
  // export subpath, so the twelfth cohort component is read out of BUNDLED CODE like the other nine.
  intellisense: ['packages/workflow-designer-intellisense', 'WORKFLOW_DESIGNER_INTELLISENSE_PACKAGE_VERSION'],
  playground: ['packages/workflow-designer-playground', 'HEXASYNC_WORKFLOW_PLAYGROUND_PACKAGE_VERSION'],
});
const readOwnedProtocolVersionConstant = async (relativePath, name) => {
  const source = await readFile(new URL(relativePath, repositoryRoot), 'utf8');
  const match = source.match(new RegExp(`export const ${name} = ['"]?([^'"\\\\s;]+)['"]? as const;`));
  if (match?.[1] === undefined) {
    throw new Error(`${relativePath} does not export ${name} as a literal version constant.`);
  }
  return match[1];
};
const [profileSchema, compiler, diagnostics, mcp] = await Promise.all([
  readOwnedProtocolVersionConstant('packages/workflow-designer-profile/src/protocolVersions.ts', 'DESIGNER_PROFILE_SCHEMA_VERSION'),
  readOwnedProtocolVersionConstant('packages/workflow-designer-profile/src/protocolVersions.ts', 'DESIGNER_COMPILER_PROTOCOL_VERSION'),
  readOwnedProtocolVersionConstant('packages/workflow-designer-profile/src/protocolVersions.ts', 'DESIGNER_DIAGNOSTIC_SCHEMA_VERSION'),
  readOwnedProtocolVersionConstant('packages/workflow-designer-mcp/src/protocolVersion.ts', 'WORKFLOW_DESIGNER_MCP_PROTOCOL_VERSION'),
]);
const protocols = Object.freeze({ profileSchema, compiler, diagnostics, mcp });

const manifestVersions = Object.fromEntries(await Promise.all(
  Object.entries(manifests).map(async ([key, relativePath]) => {
    const manifest = JSON.parse(await readFile(new URL(relativePath, repositoryRoot), 'utf8'));
    if (typeof manifest.version !== 'string' || manifest.version.length === 0) {
      throw new Error(`${relativePath} has no package version.`);
    }
    return [key, manifest.version];
  }),
));
/**
 * The emitted key ORDER, declared once, because it is asserted.
 *
 * `releaseCohort.atdd.spec.ts` compares `Object.keys(committedCohort.components)` against
 * `WORKFLOW_DESIGNER_COMPONENT_KEYS`, and the BOM hash is taken over `JSON.stringify`, so key order
 * is part of the artefact. `intellisense` sits between `mcp` and `playground` to match
 * `src/releaseCohort.ts` and the reading order Story 4.1 AC-2 gives the status surface.
 */
const componentOrder = Object.freeze([
  'profile', 'compiler', 'core', 'rendererVue', 'rendererReact', 'rendererVanilla',
  'docs', 'mcp', 'intellisense', 'playground', 'extension', 'parityCorpus',
]);
const resolvedComponents = { ...manifestVersions };
/**
 * The parity corpus, hashed.
 *
 * ⛔ THE FIXTURES THEMSELVES, not the file that holds them. `REAL_WORKFLOW_FIXTURES` is the corpus
 * `comparePlaygroundParityCorpus` measures every renderer against, so an edited fixture changes what
 * the release actually claims — and nothing in the BOM saw it before. Keys are sorted recursively so
 * a re-ordered object literal is not a drift, and the import is of the BUILT entry because that is
 * the artefact the cohort ships.
 */
const canonicalise = (value, path = '$') => {
  if (Array.isArray(value)) return value.map((entry, index) => canonicalise(entry, `${path}[${index}]`));
  if (value !== null && typeof value === 'object') {
    // ⛔ PLAIN OBJECTS ONLY. `JSON.stringify` renders a Map, a Set and an empty object all as `{}`,
    // and drops `undefined` outright, so a fixture that grew one of them would hash IDENTICALLY to
    // the corpus before the change and the parity drift would go undetected.
    if (Object.getPrototypeOf(value) !== Object.prototype && Object.getPrototypeOf(value) !== null) {
      throw new Error(`${path} is a ${value.constructor?.name ?? 'non-plain'} value, which has no canonical JSON form.`);
    }
    return Object.fromEntries(Object.keys(value).sort().map(key => [key, canonicalise(value[key], `${path}.${key}`)]));
  }
  if (value === undefined || typeof value === 'function' || typeof value === 'symbol' || typeof value === 'bigint') {
    throw new Error(`${path} is ${typeof value}, which has no canonical JSON form.`);
  }
  return value;
};
const playgroundEntry = new URL('packages/workflow-designer-playground/dist/index.js', repositoryRoot);
let REAL_WORKFLOW_FIXTURES;
try {
  ({ REAL_WORKFLOW_FIXTURES } = await import(playgroundEntry.href));
} catch (error) {
  // The parity hash is taken from the BUILT entry, because that is the artefact the cohort ships.
  throw new Error(
    `${fileURLToPath(playgroundEntry)} could not be imported — run \`yarn build:packages\` first. `
    + `(${error?.message ?? error})`,
  );
}
if (!Array.isArray(REAL_WORKFLOW_FIXTURES) || REAL_WORKFLOW_FIXTURES.length === 0) {
  throw new Error('The playground package exported no REAL_WORKFLOW_FIXTURES parity corpus.');
}
resolvedComponents.parityCorpus = `sha256:${createHash('sha256')
  .update(JSON.stringify(canonicalise(REAL_WORKFLOW_FIXTURES)))
  .digest('hex')}`;

const components = Object.fromEntries(componentOrder.map(key => {
  if (resolvedComponents[key] === undefined) {
    throw new Error(`The cohort declares a ${key} component that this generator does not resolve.`);
  }
  return [key, resolvedComponents[key]];
}));
for (const key of Object.keys(resolvedComponents)) {
  if (!componentOrder.includes(key)) {
    throw new Error(`This generator resolves a ${key} component that the cohort does not declare.`);
  }
}

const unhashed = { components, protocols };
const canonical = JSON.stringify(unhashed);
const cohort = Object.freeze({
  ...unhashed,
  bomHash: `sha256:${createHash('sha256').update(canonical).digest('hex')}`,
});
const json = `${JSON.stringify(cohort, null, 2)}\n`;
const source = (constantName) => `/* Generated by scripts/generate-release-cohort.mjs. Do not edit. */\n` +
  `import type { WorkflowDesignerReleaseCohort } from './releaseCohort.js';\n\n` +
  `export const ${constantName} = ${JSON.stringify(cohort, null, 2)} as const satisfies WorkflowDesignerReleaseCohort;\n`;
const versionConstantSource = (constantName, version) =>
  `/* Generated by packages/workflow-designer-vscode/scripts/generate-release-cohort.mjs. Do not edit. */\n` +
  `export const ${constantName} = '${version}' as const;\n`;

const targets = [
  [new URL('assets/release-cohort.json', packageRoot), json],
  [new URL('packages/workflow-designer-mcp/release-cohort.json', repositoryRoot), json],
  ...Object.entries(versionConstants).map(([key, [directory, constantName]]) => [
    new URL(`${directory}/src/packageVersion.ts`, repositoryRoot),
    versionConstantSource(constantName, components[key]),
  ]),
  // Only the EMBEDDED snapshot is generated. `src/actualReleaseCohort.ts` is hand-written and reads
  // the real public protocol constants, so the two sides of the cohort comparison cannot be the same
  // bytes from the same run.
  [new URL('src/generatedReleaseCohort.ts', packageRoot), source('EMBEDDED_WORKFLOW_DESIGNER_RELEASE_COHORT')],
];
const mode = process.argv.includes('--write') ? 'write' : process.argv.includes('--check') ? 'check' : undefined;
if (mode === undefined) throw new Error('Use --write or --check.');

for (const [target, expected] of targets) {
  if (mode === 'write') {
    await mkdir(new URL('./', target), { recursive: true });
    await writeFile(target, expected, 'utf8');
    continue;
  }
  let actual;
  try {
    actual = await readFile(target, 'utf8');
  } catch {
    actual = undefined;
  }
  if (actual !== expected) {
    throw new Error(`${fileURLToPath(target)} is stale. Run yarn cohort:write.`);
  }
}
console.log(`Workflow Designer release cohort ${cohort.bomHash} ${mode === 'write' ? 'written' : 'verified'}.`);
