// @vitest-environment jsdom
/// <reference lib="dom" />
import { afterEach, describe, expect, test } from 'vitest';
import { compileDesignerProfile, exportDesignerProfileYaml, type WorkflowDefinition, type WorkflowDesign } from '@beehexa/workflow-designer-core';
import * as playground from '../index.js';
import { profileStudioWorkspaceControls, compositionWorkspaceControls } from '../workspaceSessionCoordination.js';

const ROOT = 'transaction-flow';
const profile = () => ({
  schemaVersion: 1, metadata: { id: 'transactions', name: 'Transactions' }, activeThemeId: 'light',
  themes: {}, tokens: {},
  shapes: {
    default: { geometry: 'rectangle', sizing: { mode: 'fixed', width: 160, height: 80 } },
    unknown: { geometry: 'rectangle', sizing: { mode: 'fixed', width: 160, height: 80 } },
  },
  nodeRules: [], connectivityRules: [], canvas: {}, sampleWorkflows: [],
});
const workflow = (): WorkflowDefinition<playground.PlaygroundSampleStep> => ({
  id: ROOT, name: 'Transactions', steps: [
    { id: 'start', name: 'Start', rootStep: true, next: { routeKey: playground.PLAYGROUND_SAMPLE_ROUTE_KEY, routes: { next: 'done' } } },
    { id: 'done', name: 'Done' },
  ],
});
const design = (): WorkflowDesign => ({ schemaVersion: 1, workflowPath: [ROOT], nodes: {}, edges: {} });
const registrations = [{ hostId: 'transactions', routeId: ROOT, protocolVersion: 1 as const,
  adapter: { id: 'transactions', protocolVersion: 1 as const, capabilities: [] } }];
const cleanups: Array<() => void> = [];
afterEach(() => { while (cleanups.length) cleanups.pop()!(); });

const mount = async () => {
  const studio = playground.createPlaygroundProfileStudioSession({ profile: profile(), workflow: workflow(), design: design(), registrations, initialFocus: { kind: 'theme' } });
  const composition = playground.createSampleWorkflowCompositionSession({ profile: compileDesignerProfile(profile()), workflow: workflow(), design: design(), registrations });
  expect((await studio.open()).ok).toBe(true);
  expect((await composition.open()).ok).toBe(true);
  const history = playground.createPlaygroundWorkspaceHistorySession({ profileStudioSession: studio, compositionSession: composition });
  const container = document.createElement('main');
  document.body.append(container);
  // The model/projections are under test; real canvas painting is exercised by the browser smoke.
  const workspace = playground.mountPlaygroundWorkspace({ container, studioSession: studio, compositionSession: composition, historySession: history,
    renderers: { adapters: { vanilla: { mode: 'vanilla', mount: () => ({ dispose: () => undefined }) } }, initialMode: 'vanilla' }, initialViewportWidth: 1280 });
  cleanups.push(() => { workspace.dispose(); history.dispose(); container.remove(); });
  await workspace.settleRenderer();
  return { studio, composition, history, workspace, container };
};
const bytes = (snapshot: playground.PlaygroundResolvedSnapshot) => JSON.stringify({
  profile: exportDesignerProfileYaml(snapshot.state.profile), workflow: snapshot.state.workflow, design: snapshot.state.design,
});
const region = (container: HTMLElement, label: string) => {
  const element = container.querySelector<HTMLElement>(`[role="region"][aria-label="${label}"]`);
  expect(element, `visible read-only ${label}`).not.toBeNull();
  return element!;
};

describe('Story 9.10 — one transactional workspace', () => {
  test('all five editors share ordered byte-identical undo and redo', async () => {
    const { workspace, history } = await mount();
    const states = [bytes(history.getView().snapshot)];
    expect((await workspace.authorTheme({ kind: 'createTheme', themeId: 'brand', parentId: 'light' })).ok).toBe(true);
    states.push(bytes(history.getView().snapshot));
    expect((await workspace.authorShape({ kind: 'createShape', shapeId: 'card', geometry: 'hexagon' })).ok).toBe(true);
    states.push(bytes(history.getView().snapshot));
    expect((await workspace.authorNodeRule({ kind: 'createNodeRule', ruleId: 'root', matcherKind: 'simple' })).ok).toBe(true);
    states.push(bytes(history.getView().snapshot));
    expect((await workspace.authorConnectivityRule({ kind: 'createConnectivityRule', ruleId: 'flow', sourceShapeId: 'default', targetShapeId: null, color: '#7c3aed' })).ok).toBe(true);
    states.push(bytes(history.getView().snapshot));
    expect((await workspace.author({ kind: 'renameStep', nodeId: 'done', name: 'Delivered' })).ok).toBe(true);
    states.push(bytes(history.getView().snapshot));
    expect(history.getView().undoDepth).toBe(5);
    for (const expected of states.slice(0, -1).reverse()) {
      expect((await history.undo()).ok).toBe(true);
      expect(bytes(history.getView().snapshot)).toBe(expected);
    }
    expect(history.getView().dirty).toBe(false);
    for (const expected of states.slice(1)) {
      expect((await history.redo()).ok).toBe(true);
      expect(bytes(history.getView().snapshot)).toBe(expected);
    }
  });

  test('immediate undo follows an in-flight command and divergent queued edits preserve each other', async () => {
    const { workspace, history } = await mount();
    const baseline = bytes(history.getView().snapshot);
    const edit = workspace.authorTheme({ kind: 'createTheme', themeId: 'brand', parentId: 'light' });
    const undo = history.undo();
    expect((await edit).ok).toBe(true);
    expect((await undo).ok).toBe(true);
    expect(bytes(history.getView().snapshot)).toBe(baseline);
    expect((await history.redo()).ok).toBe(true);
    const shape = workspace.authorShape({ kind: 'createShape', shapeId: 'card', geometry: 'hexagon' });
    const rule = workspace.authorNodeRule({ kind: 'createNodeRule', ruleId: 'root', matcherKind: 'simple' });
    expect((await shape).ok).toBe(true);
    expect((await rule).ok).toBe(true);
    expect(history.getView().snapshot.state.profile.shapes.card?.geometry).toBe('hexagon');
    expect(history.getView().snapshot.state.profile.nodeRules.map(candidate => candidate.id)).toEqual(['root']);
  });

  test('public session edits cannot bypass history or publish partially adopted state', async () => {
    const { studio, composition, history } = await mount();
    const observed: boolean[] = [];
    const observe = () => observed.push(studio.getView()!.snapshot === history.getView().snapshot && composition.getView()!.snapshot === history.getView().snapshot);
    cleanups.push(profileStudioWorkspaceControls(studio)!.subscribe(observe));
    cleanups.push(compositionWorkspaceControls(composition)!.subscribe(observe));
    cleanups.push(history.subscribe(observe));
    expect((await studio.applyProfile({ ...profile(), activeThemeId: 'dark' }, { kind: 'theme' })).ok).toBe(true);
    expect((await composition.apply({ kind: 'changeNode', workflowPath: [ROOT], nodeId: 'done', step: { id: 'done', name: 'Delivered' } })).ok).toBe(true);
    expect(history.getView().undoDepth).toBe(2);
    expect(studio.getView()!.snapshot).toBe(history.getView().snapshot);
    expect(composition.getView()!.snapshot).toBe(history.getView().snapshot);
    expect(studio.getView()!.revision).toBe(history.getView().revision);
    expect(composition.getView()!.revision).toBe(history.getView().revision);
    expect(observed).toEqual([true, true, true, true, true, true]);
    expect((await history.undo()).ok).toBe(true);
    expect(history.getView().snapshot.state.workflow.steps[1]?.name).toBe('Done');
    expect(history.getView().snapshot.state.profile.activeThemeId).toBe('dark');
  });

  test('Content Preview and Diagnostics update live on edits, refusals and undo', async () => {
    const { workspace, history, container } = await mount();
    workspace.navigate('content-preview');
    const preview = region(container, 'Resolved content preview');
    expect(preview.hidden).toBe(false);
    expect(preview.textContent).toContain('Done');
    expect((await workspace.author({ kind: 'renameStep', nodeId: 'done', name: 'Delivered' })).ok).toBe(true);
    expect(preview.textContent).toContain('Delivered');
    expect(preview.textContent).not.toContain('Done');
    workspace.navigate('diagnostics');
    const diagnostics = region(container, 'Current diagnostics');
    expect(diagnostics.hidden).toBe(false);
    expect(diagnostics.textContent).not.toContain('DESIGNER_NODE_RULE_MULTI_MATCH');
    expect((await workspace.authorNodeRule({ kind: 'createNodeRule', ruleId: 'first', matcherKind: 'simple' })).ok).toBe(true);
    expect((await workspace.authorNodeRule({ kind: 'createNodeRule', ruleId: 'second', matcherKind: 'simple' })).ok).toBe(true);
    expect(diagnostics.textContent).toContain('DESIGNER_NODE_RULE_MULTI_MATCH');
    expect(diagnostics.textContent).toContain('start');
    const before = diagnostics.textContent;
    expect((await workspace.authorNodeRule({ kind: 'setNodeRulePriority', ruleId: 'first', priority: 1.5 })).ok).toBe(false);
    expect(diagnostics.textContent).toBe(before);
    expect((await history.undo()).ok).toBe(true);
    expect(diagnostics.textContent).not.toContain('DESIGNER_NODE_RULE_MULTI_MATCH');
  });

  test('every destination exposes dirty state and replacement is one atomic undoable transition', async () => {
    const { workspace, history, studio, composition, container } = await mount();
    expect((await workspace.author({ kind: 'renameStep', nodeId: 'done', name: 'Delivered' })).ok).toBe(true);
    workspace.setViewportWidth(480);
    for (const destination of playground.PLAYGROUND_WORKSPACE_DESTINATIONS) {
      workspace.navigate(destination.id);
      const status = container.querySelector<HTMLElement>('[aria-label="Workspace state"]')!;
      expect(status.hidden).toBe(false);
      expect(status.textContent).toContain('Unsaved');
    }
    const before = history.getView();
    expect((await history.previewReplacement({ profile: { ...profile(), activeThemeId: 'missing' }, workflow: workflow(), design: design() })).ok).toBe(false);
    expect(history.getView()).toBe(before);
    const replacement = await history.previewReplacement({ profile: { ...profile(), activeThemeId: 'dark' }, workflow: { ...workflow(), name: 'Replacement' }, design: design() });
    expect(replacement.ok).toBe(true);
    if (!replacement.ok) throw new Error('Replacement refused');
    const observed: string[] = [];
    const unsubscribe = history.subscribe(view => {
      expect(studio.getView()!.snapshot).toBe(view.snapshot);
      expect(composition.getView()!.snapshot).toBe(view.snapshot);
      observed.push(view.snapshot.state.workflow.name!);
    });
    cleanups.push(unsubscribe);
    expect((await history.replace(replacement.preview)).ok).toBe(true);
    expect(history.getView().undoDepth).toBe(2);
    expect(observed).toEqual(['Replacement']);
    expect((await history.replace(replacement.preview)).ok).toBe(false);
    const replacedBytes = bytes(history.getView().snapshot);
    expect((await workspace.authorShape({ kind: 'createShape', shapeId: 'replacement-card', geometry: 'hexagon' })).ok).toBe(true);
    expect(history.getView().snapshot.state.profile.activeThemeId).toBe('dark');
    expect(history.getView().snapshot.state.workflow.name).toBe('Replacement');
    expect((await history.undo()).ok).toBe(true);
    expect(bytes(history.getView().snapshot)).toBe(replacedBytes);
    expect((await history.undo()).ok).toBe(true);
    expect(bytes(history.getView().snapshot)).toBe(bytes(before.snapshot));
    history.markClean();
    expect(workspace.getView().dirty).toBe(false);
  });

  test('queued commands own their input and old snapshots remain unchanged', async () => {
    const { workspace, history } = await mount();
    const baseline = history.getView().snapshot;
    const baselineBytes = bytes(baseline);
    const command = { kind: 'renameStep' as const, nodeId: 'done', name: 'Delivered' };
    const edit = workspace.author(command);
    command.name = 'Caller mutation';
    expect((await edit).ok).toBe(true);
    expect(history.getView().snapshot.state.workflow.steps[1]?.name).toBe('Delivered');
    expect(bytes(baseline)).toBe(baselineBytes);
  });
});
