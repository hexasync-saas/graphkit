import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  consumerEntryFrameworkViolations,
  measureConsumerEntries,
} from '../scripts/lib/consumerEntryFrameworks.mjs';
import type {
  ConsumerEntryMeasurement,
  ConsumerEntryReport,
} from '../scripts/lib/consumerEntryFrameworks.mjs';

/**
 * Story 9.3 (FR100, NFR42) - a Vue consumer never ships React, and a React consumer never ships Vue.
 *
 * Every public `@beehexa/workflow-designer-*` export entry, and a bare Vue and a bare React application importing
 * only their own playground subpath, is bundled for real (esbuild, browser, production, minified) and its framework
 * closure is read from the metafile. Overlays plant regressions virtually; the tree is never mutated.
 */
const ROOT = process.cwd();
const PLAYGROUND = '@beehexa/workflow-designer-playground';
const PLAYGROUND_SOURCE = 'packages/workflow-designer-playground/src';
const REACT_RUNTIME = ['react', 'react-dom', 'scheduler', '@xyflow/react', '@xyflow/system'];
const VUE_RUNTIME = ['vue', '@vue/runtime-core', '@vue/runtime-dom', '@vue/reactivity', '@vue/shared', '@vue-flow/core'];

const byEntry = (report: ConsumerEntryReport, entry: string): ConsumerEntryMeasurement => {
  const measurement = report.measurements.find((candidate) => candidate.entry === entry);
  if (measurement === undefined) throw new Error(`${entry} was not measured.`);
  return measurement;
};
const runtimePackagesOf = (measurement: ConsumerEntryMeasurement) =>
  measurement.runtimePackages.map((runtime) => runtime.packageName);

describe('Story 9.3 - every consumer entry carries only the framework its consumer asked for', () => {
  it('[P0] splits the playground into per-framework subpaths that each reach only their own framework', async () => {
    const report = await measureConsumerEntries({ root: ROOT, include: ['exports'] });
    const frameworks = Object.fromEntries(report.measurements.map((measurement) => [measurement.entry, measurement.frameworks]));

    // Non-vacuity: every public package's main entry was bundled.
    expect(report.measurements.length).toBeGreaterThan(25);
    expect(frameworks).toMatchObject({
      [PLAYGROUND]: ['react', 'vue'],
      [`${PLAYGROUND}/react`]: ['react'],
      [`${PLAYGROUND}/vue`]: ['vue'],
      [`${PLAYGROUND}/vanilla`]: [],
      [`${PLAYGROUND}/profileFolderSession`]: [],
      [`${PLAYGROUND}/packageVersion`]: [],
      '@beehexa/workflow-designer-react': ['react'],
      '@beehexa/workflow-designer-vue': ['vue'],
      '@beehexa/workflow-designer-vanilla': [],
      '@beehexa/workflow-designer-core': [],
    });
    expect(runtimePackagesOf(byEntry(report, `${PLAYGROUND}/vue`))).not.toEqual(expect.arrayContaining(['react']));
    expect(runtimePackagesOf(byEntry(report, `${PLAYGROUND}/vue`)).filter((name) => REACT_RUNTIME.includes(name))).toEqual([]);
    expect(runtimePackagesOf(byEntry(report, `${PLAYGROUND}/react`)).filter((name) => VUE_RUNTIME.includes(name))).toEqual([]);
    expect(consumerEntryFrameworkViolations(report)).toEqual([]);
  });

  it('[P0] builds a bare Vue application with no React and a bare React application with no Vue', async () => {
    const report = await measureConsumerEntries({ root: ROOT });
    const vueApplication = byEntry(report, 'bare-vue-application');
    const reactApplication = byEntry(report, 'bare-react-application');
    const everything = byEntry(report, PLAYGROUND);

    expect(vueApplication.frameworks).toEqual(['vue']);
    expect(runtimePackagesOf(vueApplication).filter((name) => REACT_RUNTIME.includes(name))).toEqual([]);
    expect(runtimePackagesOf(vueApplication)).toEqual(expect.arrayContaining(['@vue-flow/core', '@vue/runtime-dom']));
    expect(reactApplication.frameworks).toEqual(['react']);
    expect(runtimePackagesOf(reactApplication).filter((name) => VUE_RUNTIME.includes(name))).toEqual([]);
    expect(runtimePackagesOf(reactApplication)).toEqual(expect.arrayContaining(['@xyflow/react', 'react-dom']));
    // The split is what a consumer pays for: each bare application is smaller than the everything entry.
    expect(vueApplication.bytes).toBeLessThan(everything.bytes);
    expect(reactApplication.bytes).toBeLessThan(everything.bytes);
    expect(consumerEntryFrameworkViolations(report)).toEqual([]);
  });

  it('[P0] fails naming the entry, its owner, the runtime and the chain when an entry pulls an unrequested framework', async () => {
    const report = await measureConsumerEntries({
      root: ROOT,
      include: ['exports'],
      overlay: {
        [`${PLAYGROUND_SOURCE}/vue.ts`]: `${readFileSync(`${PLAYGROUND_SOURCE}/vue.ts`, 'utf8')}\n`
          + "export { createElement as leakedReactElement } from 'react';\n",
      },
    });
    const violations = consumerEntryFrameworkViolations(report);

    expect(violations).toEqual([
      expect.stringMatching(new RegExp(
        `^@beehexa/workflow-designer-playground/vue \\(owner ${PLAYGROUND}\\) pulls the react runtime react it did not ask for, `
        + `via consumer-entry:export:${PLAYGROUND}/vue -> ${PLAYGROUND_SOURCE}/vue\\.ts -> node_modules/react/`,
      )),
    ]);
  });

  it('[P0] attributes a transitive re-entry through the barrel to the entry it leaks into', async () => {
    const report = await measureConsumerEntries({
      root: ROOT,
      include: ['exports'],
      overlay: {
        [`${PLAYGROUND_SOURCE}/vanilla.ts`]: `${readFileSync(`${PLAYGROUND_SOURCE}/vanilla.ts`, 'utf8')}\n`
          + "export { runWorkflowFixture } from './index.js';\n",
      },
    });
    const violations = consumerEntryFrameworkViolations(report);
    const vanilla = `${PLAYGROUND}/vanilla (owner ${PLAYGROUND})`;

    expect(violations.length).toBeGreaterThan(0);
    expect(violations.every((violation) => violation.startsWith(vanilla))).toBe(true);
    expect(violations).toEqual(expect.arrayContaining([
      expect.stringContaining(`${vanilla} pulls the react runtime react-dom it did not ask for, via `),
      expect.stringContaining(`${vanilla} pulls the vue runtime @vue-flow/core it did not ask for, via `),
    ]));
    expect(violations.every((violation) => violation.includes(`${PLAYGROUND_SOURCE}/index.ts`))).toBe(true);
  });

  it('[P1] fails when a per-framework entry stops carrying its argued framework', async () => {
    const report = await measureConsumerEntries({
      root: ROOT,
      include: ['exports'],
      overlay: { [`${PLAYGROUND_SOURCE}/react.ts`]: "export * from './vanilla.js';\n" },
    });

    expect(consumerEntryFrameworkViolations(report)).toEqual([
      `${PLAYGROUND}/react (owner ${PLAYGROUND}) no longer carries its argued react runtime.`,
    ]);
  });

  it('[P1] refuses to measure an advertised entry whose source does not exist instead of skipping it', async () => {
    const manifestPath = 'packages/workflow-designer-playground/package.json';
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8')) as { exports: Record<string, unknown> };
    const ghost = { ...manifest, exports: { ...manifest.exports, './ghost': { types: './dist/ghost.d.ts', default: './dist/ghost.js' } } };

    await expect(measureConsumerEntries({
      root: ROOT,
      include: ['exports'],
      overlay: { [manifestPath]: JSON.stringify(ghost) },
    })).rejects.toThrow(
      `${PLAYGROUND}/ghost targets ./dist/ghost.js, but packages/workflow-designer-playground/src/ghost.ts(x) does not exist.`,
    );
  });

  it('[P0] exposes the session surface plus only its own renderer adapters from each framework subpath', async () => {
    const [everything, vue, react, vanilla] = await Promise.all([
      import('@beehexa/workflow-designer-playground'),
      import('@beehexa/workflow-designer-playground/vue'),
      import('@beehexa/workflow-designer-playground/react'),
      import('@beehexa/workflow-designer-playground/vanilla'),
    ]);
    const adapters = (module: object) => Object.keys(module).filter((name) => /^create(?:Vue|React|Vanilla)Playground/.test(name)).sort();

    expect(adapters(vue)).toEqual(['createVuePlaygroundParityRendererAdapter', 'createVuePlaygroundRendererAdapter']);
    expect(adapters(react)).toEqual(['createReactPlaygroundParityRendererAdapter', 'createReactPlaygroundRendererAdapter']);
    expect(adapters(vanilla)).toEqual(['createVanillaPlaygroundParityRendererAdapter', 'createVanillaPlaygroundRendererAdapter']);
    for (const subpath of [vue, react, vanilla]) {
      expect(subpath.createPlaygroundSession).toBe(everything.createPlaygroundSession);
      expect(subpath.createPlaygroundParitySession).toBe(everything.createPlaygroundParitySession);
      expect(subpath.mountPlaygroundWorkspace).toBe(everything.mountPlaygroundWorkspace);
      expect(Object.keys(subpath)).not.toContain('runWorkflowFixture');
    }
    // `.` stays the documented everything entry: all three adapter families and the cross-framework fixture runner.
    expect(adapters(everything)).toEqual([...adapters(react), ...adapters(vanilla), ...adapters(vue)].sort());
    expect(typeof everything.runWorkflowFixture).toBe('function');
  });
});
