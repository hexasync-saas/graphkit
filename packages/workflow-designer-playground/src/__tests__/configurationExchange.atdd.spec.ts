// @vitest-environment jsdom
/// <reference lib="dom" />
import { afterEach, describe, expect, test } from 'vitest';
import { File as NativeFile } from 'node:buffer';
import { compileDesignerProfile, exportDesignerProfileYaml, type WorkflowDefinition, type WorkflowDesign } from '@beehexa/workflow-designer-core';
import * as api from '../playgroundSurface.js';

const profile = () => ({ schemaVersion: 1, metadata: { id: 'portable', name: 'Portable' }, activeThemeId: 'light', themes: {}, tokens: {}, shapes: {
  default: { geometry: 'rectangle', sizing: { mode: 'fixed', width: 160, height: 80 } },
  unknown: { geometry: 'rectangle', sizing: { mode: 'fixed', width: 160, height: 80 } },
}, nodeRules: [], connectivityRules: [], canvas: {}, sampleWorkflows: [] });
const workflow = (): WorkflowDefinition<api.PlaygroundSampleStep> => ({ id: 'portable-flow', name: 'Consumer-owned source', steps: [
  { id: 'start', name: 'Start', rootStep: true, next: { routeKey: api.PLAYGROUND_SAMPLE_ROUTE_KEY, routes: { next: 'done' } } }, { id: 'done', name: 'Done' },
] });
const design = (): WorkflowDesign => ({ schemaVersion: 1, workflowPath: ['portable-flow'], nodes: {}, edges: {} });
const registrations = [{ hostId: 'portable', routeId: 'portable-flow', protocolVersion: 1 as const,
  adapter: { id: 'portable', protocolVersion: 1 as const, capabilities: [] } }];
const cleanups: Array<() => void> = [];
afterEach(() => { while (cleanups.length) cleanups.pop()!(); });
const mount = async () => {
  const studio = api.createPlaygroundProfileStudioSession({ profile: profile(), workflow: workflow(), design: design(), registrations, initialFocus: { kind: 'theme' } });
  const composition = api.createSampleWorkflowCompositionSession({ profile: compileDesignerProfile(profile()), workflow: workflow(), design: design(), registrations });
  expect((await studio.open()).ok).toBe(true); expect((await composition.open()).ok).toBe(true);
  const history = api.createPlaygroundWorkspaceHistorySession({ profileStudioSession: studio, compositionSession: composition });
  const container = document.createElement('main'); document.body.append(container);
  const workspace = api.mountPlaygroundWorkspace({ container, studioSession: studio, compositionSession: composition, historySession: history,
    renderers: { adapters: { vanilla: { mode: 'vanilla', mount: () => ({ dispose() {} }) } }, initialMode: 'vanilla' }, initialViewportWidth: 1280 });
  cleanups.push(() => { workspace.dispose(); history.dispose(); container.remove(); });
  await workspace.settleRenderer();
  return { studio, history, workspace, container };
};
const exchange = (mounted: { history: api.PlaygroundWorkspaceHistorySession; studio: api.PlaygroundProfileStudioSession<api.PlaygroundSampleStep> }) => api.createPlaygroundConfigurationExchangeSession({ historySession: mounted.history, studioSession: mounted.studio });
const encoded = (name: string, value: unknown) => ({ name, bytes: new TextEncoder().encode(JSON.stringify(value)) });

describe('Story 9.13 — portable configuration, not workflow fixtures', () => {
  test('paired import retains all profile/design data and consumer workflow as one undoable replacement', async () => {
    const source = await mount(), target = await mount();
    await source.workspace.authorTheme({ kind: 'createTheme', themeId: 'brand', parentId: 'light' });
    await source.workspace.authorShape({ kind: 'createShape', shapeId: 'card', geometry: 'hexagon' });
    const positioned: WorkflowDesign = { ...design(), viewport: { x: -0, y: 21, width: 1024, height: 768, scale: 1.25 },
      nodes: { start: { workflowPath: ['portable-flow'], nodeId: 'start', position: { x: 234, y: 123 }, size: { width: 200, height: 90 }, rendererData: { note: 'inert' } } },
      extensions: { portable: { amount: -0, label: '𝄞' } } };
    const staged = await source.history.previewReplacement({ profile: source.history.getView().snapshot.state.profile, workflow: workflow(), design: positioned });
    expect(staged.ok).toBe(true); if (!staged.ok) throw new Error('source refused'); await source.history.replace(staged.preview);
    const files = exchange(source).exportFiles();
    expect(files.map(file => file.name)).toEqual(['designer.yaml', 'workflow-design.json']);
    expect(new TextDecoder().decode(files[0]!.bytes)).not.toContain('Consumer-owned source');
    const targetExchange = exchange(target), baseline = target.history.getView(), originalWorkflow = baseline.snapshot.state.workflow;
    const prepared = await targetExchange.prepareImport(files);
    expect(prepared.ok).toBe(true); expect(target.history.getView()).toBe(baseline);
    if (!prepared.ok) throw new Error(prepared.reason);
    expect((await targetExchange.activateImport(prepared.preview)).ok).toBe(true);
    const imported = target.history.getView();
    expect(imported.undoDepth).toBe(1); expect(imported.snapshot.state.workflow).toEqual(originalWorkflow);
    expect(imported.snapshot.state.design).toEqual(positioned);
    expect(exportDesignerProfileYaml(imported.snapshot.state.profile)).toEqual(files[0]!.bytes);
    expect(exchange(target).exportFiles()).toEqual(files);
    expect(imported.snapshot.scene.nodes.map(node => node.bounds)).toEqual(source.history.getView().snapshot.scene.nodes.map(node => node.bounds));
    await target.history.undo(); expect(target.history.getView().snapshot).toBe(baseline.snapshot);
    await target.history.redo(); expect(exchange(target).exportFiles()).toEqual(files);
  });

  test('missing, extra, malformed, wrong-version, wrong-workflow and executable design refuse without publication', async () => {
    const target = await mount(), session = exchange(target), files = session.exportFiles(), baseline = target.history.getView();
    const invalidPairs = [
      files.slice(0, 1), [...files, encoded('unexpected.json', {})],
      [encoded('designer.yaml', { schemaVersion: 99 }), files[1]!],
      [files[0]!, { name: 'workflow-design.json', bytes: new TextEncoder().encode('{ broken') }],
      [files[0]!, encoded('workflow-design.json', { ...design(), schemaVersion: 99 })],
      [files[0]!, encoded('workflow-design.json', { ...design(), workflowPath: ['different'] })],
      [files[0]!, encoded('workflow-design.json', { ...design(), extensions: { callback: 'script' } })],
      [files[0]!, encoded('workflow-design.json', { ...design(), viewport: { x: 0, y: 0, width: 100, height: 100, scale: -1 } })],
      [files[0]!, { name: 'workflow-design.json', bytes: new Uint8Array(api.PLAYGROUND_CONFIGURATION_MAX_FILE_BYTES + 1) }],
      [files[0]!, { name: 'workflow-design.json', bytes: new Uint8Array([0xff]) }],
      [files[0]!, files[0]!],
    ];
    for (const pair of invalidPairs) {
      const refused = await session.prepareImport(pair);
      expect(refused.ok).toBe(false); expect(target.history.getView()).toBe(baseline);
      if (refused.ok) throw new Error('invalid accepted');
      expect(refused.reason).toMatch(/designer\.yaml|workflow-design\.json|files/u);
    }
  });

  test('cancelled and stale previews cannot overwrite newer accepted edits', async () => {
    const target = await mount(), session = exchange(target), files = session.exportFiles(), baseline = target.history.getView();
    const cancelled = await session.prepareImport(files); expect(cancelled.ok).toBe(true);
    if (!cancelled.ok) throw new Error(cancelled.reason);
    session.cancelImport(cancelled.preview);
    expect((await session.activateImport(cancelled.preview)).ok).toBe(false); expect(target.history.getView()).toBe(baseline);
    const stale = await session.prepareImport(files); expect(stale.ok).toBe(true); if (!stale.ok) throw new Error(stale.reason);
    await target.workspace.authorTheme({ kind: 'createTheme', themeId: 'newer', parentId: 'light' });
    const edited = target.history.getView();
    expect((await session.activateImport(stale.preview)).ok).toBe(false); expect(target.history.getView()).toBe(edited);
  });

  test('queued authoring cannot be silently replaced by an import prepared from the earlier workflow', async () => {
    const target = await mount(), session = exchange(target), files = session.exportFiles();
    const edit = target.workspace.author({ kind: 'renameStep', nodeId: 'done', name: 'Newer source' });
    const preparation = session.prepareImport(files);
    await edit;
    const prepared = await preparation;
    expect(prepared.ok).toBe(false);
    expect(target.history.getView().snapshot.state.workflow.steps[1]!.name).toBe('Newer source');
    expect(target.history.getView().undoDepth).toBe(1);
  });

  test('native upload previews without mutation, cancellation preserves state, activation paints accepted configuration', async () => {
    const source = await mount(), target = await mount();
    await source.workspace.authorTheme({ kind: 'setActiveTheme', themeId: 'dark' });
    const files = exchange(source).exportFiles();
    target.workspace.navigate('import-export');
    const region = target.container.querySelector<HTMLElement>('[role="region"][aria-label="Configuration import and export"]')!;
    const upload = region.querySelector<HTMLInputElement>('input[type="file"]')!;
    const activate = Array.from(region.querySelectorAll('button')).find(button => button.textContent === 'Activate configuration')!;
    const cancel = Array.from(region.querySelectorAll('button')).find(button => button.textContent === 'Cancel import')!;
    const choose = () => {
      Object.defineProperty(upload, 'files', { configurable: true, value: files.map(file => new NativeFile([file.bytes.slice()], file.name)) });
      upload.dispatchEvent(new Event('change'));
    };
    const baseline = target.history.getView();
    choose();
    await expect.poll(() => activate.disabled).toBe(false);
    expect(target.history.getView()).toBe(baseline);
    cancel.click(); expect(target.history.getView()).toBe(baseline);
    choose(); await expect.poll(() => activate.disabled).toBe(false); activate.click();
    await expect.poll(() => target.history.getView().snapshot.state.profile.activeThemeId).toBe('dark');
    expect(target.history.getView().undoDepth).toBe(1);
    expect(exchange(target).exportFiles()).toEqual(files);
    upload.dispatchEvent(new Event('cancel'));
    expect(target.history.getView().snapshot.state.profile.activeThemeId).toBe('dark');
  });
});
