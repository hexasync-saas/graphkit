// @vitest-environment jsdom
/// <reference lib="dom" />

import {
  compileDesignerProfile,
  type DesignerDiagnostic,
  type DesignerRegistration,
  type WorkflowDefinition,
  type WorkflowDesign,
  type WorkflowNavigationIdentity,
  type WorkflowNavigationSelection,
  type WorkflowRendererNode,
  type WorkflowRendererRoute,
  type WorkflowStep,
} from '@beehexa/workflow-designer-core';
import { describe, expect, test, vi } from 'vitest';
import * as playground from '../index.js';

type Row = Readonly<Record<string, unknown>>;

interface TestStep extends WorkflowStep {
  readonly id: string;
  readonly name: string;
  readonly rootStep?: boolean;
  readonly type?: string;
  readonly provider?: string;
  readonly next?: string;
  readonly subWorkflowId?: string;
}

type StudioFocus =
  | Readonly<{ kind: 'theme' }>
  | Readonly<{ kind: 'node-rule'; workflowPath: readonly string[]; nodeId: string }>
  | Readonly<{ kind: 'connectivity'; workflowPath: readonly string[]; routeId: string }>;

type WorkflowEdit =
  | Readonly<{ kind: 'addNode'; workflowPath: readonly string[]; step: TestStep }>
  | Readonly<{
      kind: 'moveNode';
      workflowPath: readonly string[];
      nodeId: string;
      position: Readonly<{ x: number; y: number }>;
    }>;

type Snapshot = playground.PlaygroundResolvedSnapshot<TestStep>;

type NodeConflictInspection = Readonly<{
  kind: 'node-rule';
  visual: WorkflowRendererNode<TestStep>;
  diagnostic: DesignerDiagnostic;
  trace: Readonly<Record<string, unknown>>;
}>;

type ConnectivityConflictInspection = Readonly<{
  kind: 'connectivity';
  visual: WorkflowRendererRoute<TestStep>;
  diagnostic: DesignerDiagnostic;
  trace: WorkflowRendererRoute<TestStep>['connectionTrace'];
}>;

type HistoryView = Readonly<{
  revision: number;
  snapshot: Snapshot;
  diagnostics: readonly DesignerDiagnostic[];
  dirty: boolean;
  canUndo: boolean;
  canRedo: boolean;
  undoDepth: number;
  redoDepth: number;
  inspection: NodeConflictInspection | ConnectivityConflictInspection | null;
}>;

type HistoryTransition =
  | Readonly<{ ok: true; view: HistoryView }>
  | Readonly<{ ok: false; view: HistoryView; diagnostics: readonly DesignerDiagnostic[] }>;

type ReplacementPreview = Readonly<{
  snapshot: Snapshot;
  diagnostics: readonly DesignerDiagnostic[];
}>;

type ReplacementPreviewResult =
  | Readonly<{ ok: true; preview: ReplacementPreview }>
  | Readonly<{ ok: false; diagnostics: readonly DesignerDiagnostic[] }>;

type HistorySession = Readonly<{
  getView: () => HistoryView;
  applyProfile: (candidate: unknown, focus: StudioFocus) => Promise<HistoryTransition>;
  applyWorkflow: (edit: WorkflowEdit) => Promise<HistoryTransition>;
  setSelection: (selection: WorkflowNavigationSelection) => HistoryView;
  undo: () => Promise<HistoryTransition>;
  redo: () => Promise<HistoryTransition>;
  markClean: () => HistoryView;
  previewReplacement: (candidate: Readonly<{
    profile: unknown;
    workflow: WorkflowDefinition<TestStep>;
    design: WorkflowDesign;
  }>) => Promise<ReplacementPreviewResult>;
  replace: (preview: ReplacementPreview) => Promise<HistoryTransition>;
  subscribe: (listener: (view: HistoryView) => void) => () => void;
  dispose: () => void;
}>;

type CreateHistorySession = (options: Readonly<{
  profileStudioSession: playground.PlaygroundProfileStudioSession<TestStep>;
  compositionSession: playground.SampleWorkflowCompositionSession<TestStep>;
  historyLimit: number;
}>) => HistorySession;

type WorkspaceMount = Readonly<{
  getView: () => Readonly<{
    snapshot: Snapshot;
    dirty: boolean;
    diagnostics: readonly DesignerDiagnostic[];
  }>;
  enterSubworkflow: (
    owner: Readonly<{ workflowPath: readonly string[]; nodeId: string }>,
  ) => Readonly<{ activeWorkflowPath: readonly string[] }>;
  dispose: () => void;
}>;

type MountWorkspace = (options: Readonly<{
  container: HTMLElement;
  studioSession: playground.PlaygroundProfileStudioSession<TestStep>;
  compositionSession: playground.SampleWorkflowCompositionSession<TestStep>;
  historySession: HistorySession;
  renderers: playground.PlaygroundWorkspaceRendererOptions<TestStep>;
  initialViewportWidth: number;
}>) => WorkspaceMount;

const requireCreateHistorySession = (): CreateHistorySession => {
  const candidate = (playground as Readonly<Record<string, unknown>>)
    .createPlaygroundWorkspaceHistorySession;
  expect(candidate, 'Story 2.5 public workspace-history session factory').toBeTypeOf('function');
  return candidate as CreateHistorySession;
};

const requireMountWorkspace = (): MountWorkspace => {
  const candidate = (playground as Readonly<Record<string, unknown>>).mountPlaygroundWorkspace;
  expect(candidate, 'Story 2.4/2.5 coordinated workspace shell').toBeTypeOf('function');
  return candidate as MountWorkspace;
};

const shape = (geometry: 'rectangle' | 'hexagon' = 'rectangle'): Row => ({
  geometry,
  sizing: { mode: 'fixed', width: 220, height: 80 },
});

const appearance = (
  color: string,
  path: 'orthogonal' | 'bezier' = 'orthogonal',
): Row => ({
  color,
  edge: { path, stroke: 'dash-dot' },
  marker: { form: 'closed-triangle', placement: 'end' },
  sourceHandle: { form: 'pill' },
  targetHandle: { form: 'triangle' },
});

const profile = (overrides: Row = {}): Row => ({
  schemaVersion: 1,
  metadata: { id: 'story-2-5', name: 'Workspace history' },
  activeThemeId: 'light',
  themes: {},
  tokens: {},
  shapes: {
    default: shape(),
    unknown: shape(),
    action: shape('hexagon'),
  },
  nodeRules: [],
  connectivityRules: [],
  canvas: {},
  sampleWorkflows: [],
  ...overrides,
});

const conflictingProfile = (overrides: Row = {}): Row => profile({
  nodeRules: [
    {
      id: 'node-winner',
      enabled: true,
      priority: 50,
      matcher: { id: 'start', type: 'TASK' },
      result: { shapeId: 'action', semanticRole: 'winner' },
    },
    {
      id: 'node-runner-up',
      enabled: true,
      priority: 50,
      matcher: { provider: 'hexasync' },
      result: { shapeId: 'default', semanticRole: 'runner-up' },
    },
  ],
  connectivityRules: [
    {
      id: 'connection-winner',
      enabled: true,
      priority: 20,
      selector: { sourceShapeId: 'action', targetShapeId: 'default' },
      appearance: appearance('#2563eb', 'bezier'),
    },
    {
      id: 'connection-runner-up',
      enabled: true,
      priority: 20,
      selector: { sourceShapeId: 'action' },
      appearance: appearance('#64748b'),
    },
  ],
  ...overrides,
});

const workflow = (steps?: readonly TestStep[]): WorkflowDefinition<TestStep> => ({
  id: 'history-preview',
  name: 'History preview',
  steps: steps ?? [
    { id: 'start', name: 'Start', rootStep: true, type: 'TASK', provider: 'hexasync', next: 'done' },
    { id: 'done', name: 'Done' },
  ],
});
const nestedWorkflow = (): WorkflowDefinition<TestStep> => ({
  id: 'history-preview',
  name: 'History preview',
  steps: [
    {
      id: 'start',
      name: 'Start',
      rootStep: true,
      type: 'TASK',
      provider: 'hexasync',
      subWorkflowId: 'child',
    },
    { id: 'done', name: 'Done' },
  ],
  subWorkflows: [{
    id: 'child',
    name: 'Child',
    steps: [{ id: 'child-start', name: 'Child start', rootStep: true }],
  }],
});


const design = (rootIdentity = 'history-preview'): WorkflowDesign => ({
  schemaVersion: 1,
  workflowPath: [rootIdentity],
  nodes: {},
  edges: {},
  viewport: { x: 0, y: 0, width: 1_280, height: 720, scale: 1 },
});

const registrations: readonly DesignerRegistration[] = Object.freeze([Object.freeze({
  hostId: 'story-2-5',
  routeId: 'history-preview',
  protocolVersion: 1,
  adapter: Object.freeze({
    id: 'story-2-5-adapter',
    protocolVersion: 1,
    capabilities: Object.freeze([]),
  }),
})]);

const requireHistorySuccess = (transition: HistoryTransition): HistoryView => {
  expect(transition.ok, transition.ok ? undefined : JSON.stringify(transition.diagnostics)).toBe(true);
  if (!transition.ok) throw new Error('Expected a successful history transition.');
  return transition.view;
};

const createOpenedWorkspace = async (
  candidateProfile: Row = profile(),
  historyLimit = 2,
  candidateWorkflow: WorkflowDefinition<TestStep> = workflow(),
): Promise<Readonly<{
  history: HistorySession;
  workspace: WorkspaceMount;
  container: HTMLElement;
  composition: playground.SampleWorkflowCompositionSession<TestStep>;
}>> => {
  const rootIdentity = candidateWorkflow.id ?? candidateWorkflow.key;
  if (rootIdentity === undefined) throw new Error('Expected a workflow identity.');
  const candidateDesign = design(rootIdentity);
  const studio = playground.createPlaygroundProfileStudioSession<TestStep>({
    profile: candidateProfile,
    workflow: candidateWorkflow,
    design: candidateDesign,
    registrations,
    initialFocus: { kind: 'theme' },
  });
  const composition = playground.createSampleWorkflowCompositionSession<TestStep>({
    profile: compileDesignerProfile(candidateProfile),
    workflow: candidateWorkflow,
    design: candidateDesign,
    registrations,
  });
  const studioOpened = await studio.open();
  const compositionOpened = await composition.open();
  expect(studioOpened.ok).toBe(true);
  expect(compositionOpened.ok).toBe(true);
  if (!studioOpened.ok || !compositionOpened.ok) throw new Error('Expected existing sessions to open.');

  const history = requireCreateHistorySession()({
    profileStudioSession: studio,
    compositionSession: composition,
    historyLimit,
  });
  const container = document.createElement('div');
  document.body.append(container);
  const workspace = requireMountWorkspace()({
    container,
    studioSession: studio,
    compositionSession: composition,
    historySession: history,
    // This suite proves history and coordination, not painting: the canvas mounts an inert renderer.
    renderers: {
      adapters: { vanilla: { mode: 'vanilla', mount: () => ({ dispose: () => undefined }) } },
      initialMode: 'vanilla',
    },
    initialViewportWidth: 1_280,
  });
  return Object.freeze({ history, workspace, composition, container });
};

const nodeSelection = (nodeId: string): WorkflowNavigationSelection => {
  const identity: WorkflowNavigationIdentity = {
    kind: 'node',
    workflowPath: ['history-preview'],
    id: nodeId,
  };
  return { nodes: [identity], routes: [], focus: identity };
};

const routeSelection = (routeId: string): WorkflowNavigationSelection => {
  const identity: WorkflowNavigationIdentity = {
    kind: 'route',
    workflowPath: ['history-preview'],
    id: routeId,
  };
  return { nodes: [], routes: [identity], focus: identity };
};

// RED: remove .skip from one scenario at a time after preserving its missing-factory failure.
describe('Story 2.5 — undo, redo, and inspect profile changes', () => {
  test('[P0] moves exactly one shared profile/workflow transition per undo and redo and bounds in-memory history (AC-1)', async () => {
    const indexedDbOpen = vi.fn(() => {
      throw new Error('Story 2.5 must not open IndexedDB.');
    });
    vi.stubGlobal('indexedDB', { open: indexedDbOpen });
    const { history, workspace, container } = await createOpenedWorkspace(profile(), 2);
    try {
      const initial = history.getView();
      expect(playground.DEFAULT_PLAYGROUND_HISTORY_LIMIT).toBe(100);
      expect(playground.MAX_PLAYGROUND_HISTORY_LIMIT).toBe(100);
      expect(initial.revision).toBe(0);
      expect(initial.dirty).toBe(false);
      expect(initial.undoDepth).toBe(0);
      expect(initial.diagnostics).toBe(initial.snapshot.scene.diagnostics);

      const singleContainer = document.createElement('div');
      const parityContainer = document.createElement('div');
      document.body.append(singleContainer, parityContainer);
      const singleMounts: Array<Readonly<{
        state: Snapshot['state'];
        scene: Snapshot['scene'];
      }>> = [];
      const parityMounts: Record<'react' | 'vanilla', Array<Readonly<{
        state: Snapshot['state'];
        scene: Snapshot['scene'];
      }>>> = { react: [], vanilla: [] };
      const rendererSession = playground.createPlaygroundSession<TestStep>({
        container: singleContainer,
        snapshot: initial.snapshot,
        adapters: {
          vue: {
            mode: 'vue',
            mount: input => {
              singleMounts.push(Object.freeze({ state: input.state, scene: input.scene }));
              return Object.freeze({ dispose: () => undefined });
            },
          },
          react: {
            mode: 'react',
            mount: input => {
              singleMounts.push(Object.freeze({ state: input.state, scene: input.scene }));
              return Object.freeze({ dispose: () => undefined });
            },
          },
          vanilla: {
            mode: 'vanilla',
            mount: input => {
              singleMounts.push(Object.freeze({ state: input.state, scene: input.scene }));
              return Object.freeze({ dispose: () => undefined });
            },
          },
        },
      });
      expect((await rendererSession.activate('vanilla')).ok).toBe(true);
      const paritySession = playground.createPlaygroundParitySession<TestStep>({
        container: parityContainer,
        modes: ['react', 'vanilla'],
        snapshot: initial.snapshot,
        dimensions: Object.freeze({ width: 640, height: 360 }),
        environment: Object.freeze({
          colorScheme: 'light',
          reducedMotion: true,
          deviceScaleFactor: 1,
          locale: 'en-US',
          timeZone: 'UTC',
          fontFamily: 'sans-serif',
          clock: '2026-09-27T00:00:00.000Z',
          animations: 'disabled',
        }),
        adapters: {
          vue: {
            mode: 'vue',
            mount: () => Object.freeze({ dispose: () => undefined }),
          },
          react: {
            mode: 'react',
            mount: input => {
              parityMounts.react.push(Object.freeze({ state: input.state, scene: input.scene }));
              return Object.freeze({ dispose: () => undefined });
            },
          },
          vanilla: {
            mode: 'vanilla',
            mount: input => {
              parityMounts.vanilla.push(Object.freeze({ state: input.state, scene: input.scene }));
              return Object.freeze({ dispose: () => undefined });
            },
          },
        },
      });
      expect((await paritySession.open()).ok).toBe(true);
      const consumerUpdates: Promise<unknown>[] = [];
      const unsubscribeConsumers = history.subscribe(view => {
        consumerUpdates.push(rendererSession.updateSharedSnapshot(view.snapshot));
        consumerUpdates.push(paritySession.updateSharedSnapshot(view.snapshot));
      });

      const profileView = requireHistorySuccess(await history.applyProfile(profile({
        activeThemeId: 'brand',
        themes: { brand: { parentId: 'light', tokens: { 'canvas.background': '#f8fafc' } } },
      }), { kind: 'theme' }));
      expect(profileView.revision).toBe(1);
      expect(profileView.undoDepth).toBe(1);
      expect(profileView.snapshot.state.workflow.steps).toHaveLength(2);

      const workflowView = requireHistorySuccess(await history.applyWorkflow({
        kind: 'addNode',
        workflowPath: ['history-preview'],
        step: { id: 'review', name: 'Review' },
      }));
      expect(workflowView.revision).toBe(2);
      expect(workflowView.undoDepth).toBe(2);
      expect(workflowView.snapshot.state.workflow.steps.map(step => step.id))
        .toEqual(['start', 'done', 'review']);

      const undoProfileOnly = requireHistorySuccess(await history.undo());
      expect(undoProfileOnly.snapshot).toBe(profileView.snapshot);
      expect(undoProfileOnly.snapshot.state.profile).toBe(profileView.snapshot.state.profile);
      expect(undoProfileOnly.snapshot.state.workflow.steps).toHaveLength(2);
      expect(undoProfileOnly.revision).toBe(3);
      expect(undoProfileOnly.undoDepth).toBe(1);
      expect(undoProfileOnly.redoDepth).toBe(1);

      const undoBaseline = requireHistorySuccess(await history.undo());
      expect(undoBaseline.snapshot).toBe(initial.snapshot);
      expect(undoBaseline.dirty).toBe(false);
      expect(undoBaseline.revision).toBe(4);
      expect(undoBaseline.undoDepth).toBe(0);
      expect(undoBaseline.redoDepth).toBe(2);

      const redoProfile = requireHistorySuccess(await history.redo());
      expect(redoProfile.snapshot).toBe(profileView.snapshot);
      const redoWorkflow = requireHistorySuccess(await history.redo());
      expect(redoWorkflow.snapshot).toBe(workflowView.snapshot);
      expect(redoWorkflow.revision).toBe(6);

      await Promise.all(consumerUpdates);
      const adjacentSnapshots = [
        profileView.snapshot,
        workflowView.snapshot,
        profileView.snapshot,
        initial.snapshot,
        profileView.snapshot,
        workflowView.snapshot,
      ];
      const singleAdjacentMounts = singleMounts.slice(-adjacentSnapshots.length);
      for (const [index, snapshot] of adjacentSnapshots.entries()) {
        expect(singleAdjacentMounts[index]?.state).toBe(snapshot.state);
        expect(singleAdjacentMounts[index]?.scene).toBe(snapshot.scene);
      }
      for (const mode of ['react', 'vanilla'] as const) {
        const parityAdjacentMounts = parityMounts[mode].slice(-adjacentSnapshots.length);
        for (const [index, snapshot] of adjacentSnapshots.entries()) {
          expect(parityAdjacentMounts[index]?.state).toBe(snapshot.state);
          expect(parityAdjacentMounts[index]?.scene).toBe(snapshot.scene);
        }
      }
      expect(rendererSession.getSnapshot()).toBe(redoWorkflow.snapshot);
      expect(paritySession.getView()?.snapshot).toBe(redoWorkflow.snapshot);
      expect(workspace.getView().diagnostics).toBe(redoWorkflow.snapshot.scene.diagnostics);
      expect(workspace.getView().snapshot).toBe(redoWorkflow.snapshot);

      const moved = requireHistorySuccess(await history.applyWorkflow({
        kind: 'moveNode',
        workflowPath: ['history-preview'],
        nodeId: 'start',
        position: { x: 160, y: 80 },
      }));
      expect(moved.undoDepth).toBe(2);
      expect(moved.canUndo).toBe(true);
      const undoMoved = requireHistorySuccess(await history.undo());
      expect(undoMoved.snapshot).toBe(workflowView.snapshot);
      const undoWorkflow = requireHistorySuccess(await history.undo());
      expect(undoWorkflow.snapshot).toBe(profileView.snapshot);
      expect(undoWorkflow.canUndo).toBe(false);
      expect(undoWorkflow.undoDepth).toBe(0);
      expect(undoWorkflow.dirty).toBe(true);
      const divergent = requireHistorySuccess(await history.applyWorkflow({
        kind: 'moveNode',
        workflowPath: ['history-preview'],
        nodeId: 'start',
        position: { x: 320, y: 120 },
      }));
      expect(divergent.canRedo).toBe(false);
      expect(divergent.undoDepth).toBe(1);
      const unavailableRedo = await history.redo();
      expect(unavailableRedo.ok).toBe(false);
      expect(unavailableRedo.view).toBe(history.getView());
      const beforeRejectedEdit = history.getView();
      const rejectedEdit = await history.applyWorkflow({
        kind: 'moveNode',
        workflowPath: ['not-active'],
        nodeId: 'start',
        position: { x: 1, y: 1 },
      });
      const divergentStudio = playground.createPlaygroundProfileStudioSession<TestStep>({
        profile: profile(),
        workflow: workflow(),
        design: design(),
        registrations,
        initialFocus: { kind: 'theme' },
      });
      const divergentComposition = playground.createSampleWorkflowCompositionSession<TestStep>({
        profile: compileDesignerProfile(profile()),
        workflow: workflow(),
        design: design(),
        registrations,
      });
      expect((await divergentStudio.open()).ok).toBe(true);
      expect((await divergentComposition.open()).ok).toBe(true);
      expect((await divergentComposition.apply({
        kind: 'addNode',
        workflowPath: ['history-preview'],
        step: { id: 'newer-composition', name: 'Newer composition' },
      })).ok).toBe(true);
      const studioBeforeRejectedCoordination = divergentStudio.getView();
      const compositionBeforeRejectedCoordination = divergentComposition.getView();
      expect(() => requireCreateHistorySession()({
        profileStudioSession: divergentStudio,
        compositionSession: divergentComposition,
        historyLimit: 2,
      })).toThrow(/one coordinated current snapshot/);
      expect(divergentStudio.getView()).toBe(studioBeforeRejectedCoordination);
      expect(divergentComposition.getView()).toBe(compositionBeforeRejectedCoordination);
      expect(rejectedEdit.ok).toBe(false);
      expect(rejectedEdit.view).toBe(beforeRejectedEdit);
      expect(history.getView()).toBe(beforeRejectedEdit);
      expect(indexedDbOpen).not.toHaveBeenCalled();
      await Promise.all(consumerUpdates);
      unsubscribeConsumers();
      rendererSession.dispose();
      paritySession.dispose();
      singleContainer.remove();
      parityContainer.remove();
    } finally {
      workspace.dispose();
      history.dispose();
      container.remove();
      vi.unstubAllGlobals();
    }
  });

  test('[P0] exposes a clean baseline and visible dirty state and replaces only an explicit successful preview (AC-2)', async () => {
    const { history, workspace, composition, container } = await createOpenedWorkspace(
      profile(),
      2,
      nestedWorkflow(),
    );
    try {
      const initial = history.getView();
      const status = container.querySelector<HTMLElement>('[role="status"][aria-label="Workspace state"]');
      const workspaceButtons = [...container.querySelectorAll<HTMLButtonElement>('button')];
      const undoButton = workspaceButtons.find(button => button.textContent === 'Undo');
      const redoButton = workspaceButtons.find(button => button.textContent === 'Redo');
      expect(undoButton?.disabled).toBe(true);
      expect(redoButton?.disabled).toBe(true);
      expect(status).not.toBeNull();
      expect(status?.textContent).toBe('Clean');
      expect(workspace.getView().dirty).toBe(false);
      const childView = workspace.enterSubworkflow({
        workflowPath: ['history-preview'],
        nodeId: 'start',
      });
      expect(childView.activeWorkflowPath).toEqual(['history-preview', 'child']);
      expect(composition.getView()?.activeWorkflowPath).toEqual(['history-preview', 'child']);

      const edited = requireHistorySuccess(await history.applyProfile(profile({
        tokens: { 'node.background': '#eff6ff' },
      }), { kind: 'theme' }));
      expect(edited.dirty).toBe(true);
      expect(workspace.getView().dirty).toBe(true);
      expect(status?.textContent).toBe('Unsaved changes');
      expect(undoButton?.disabled).toBe(false);
      expect(redoButton?.disabled).toBe(true);

      const beforeMarkClean = edited.snapshot;
      const beforeMarkCleanRevision = edited.revision;
      const beforeMarkCleanDepth = edited.undoDepth;
      const clean = history.markClean();
      expect(clean.snapshot).toBe(beforeMarkClean);
      expect(clean.revision).toBe(beforeMarkCleanRevision);
      expect(clean.undoDepth).toBe(beforeMarkCleanDepth);
      expect(clean.dirty).toBe(false);
      expect(status?.textContent).toBe('Clean');
      const undone = requireHistorySuccess(await history.undo());
      expect(undone.snapshot).toBe(initial.snapshot);
      expect(undone.dirty).toBe(true);
      expect(undoButton?.disabled).toBe(true);
      expect(redoButton?.disabled).toBe(false);
      const redone = requireHistorySuccess(await history.redo());
      expect(redone.snapshot).toBe(clean.snapshot);
      expect(redone.dirty).toBe(false);
      expect(undoButton?.disabled).toBe(false);
      expect(redoButton?.disabled).toBe(true);

      const beforeRejectedPreview = history.getView();
      const rejected = await history.previewReplacement({
        profile: profile({
          shapes: {
            default: shape(),
            unknown: shape(),
            action: { geometry: 'star', sizing: { mode: 'fixed', width: 220, height: 80 } },
          },
        }),
        workflow: workflow(),
        design: design(),
      });
      expect(rejected.ok).toBe(false);
      if (rejected.ok) throw new Error('Expected malformed replacement preview to fail.');
      expect(rejected.diagnostics).toContainEqual(expect.objectContaining({
        code: 'DESIGNER_PROFILE_SHAPE_GEOMETRY_UNSUPPORTED',
        sourcePath: ['$["shapes"]["action"]["geometry"]'],
      }));
      expect(history.getView()).toBe(beforeRejectedPreview);
      expect(status?.textContent).toBe('Clean');
      let profileGetterReads = 0;
      const accessorEnvelope = {
        workflow: workflow(),
        design: design(),
      } as unknown as playground.PlaygroundWorkspaceReplacementCandidate<TestStep>;
      Object.defineProperty(accessorEnvelope, 'profile', {
        enumerable: true,
        get: () => {
          profileGetterReads += 1;
          return profile();
        },
      });
      const rejectedAccessorEnvelope = await history.previewReplacement(accessorEnvelope);
      expect(rejectedAccessorEnvelope.ok).toBe(false);
      expect(profileGetterReads).toBe(0);
      expect(history.getView()).toBe(beforeRejectedPreview);

      const replacementWorkflow = workflow([
        { id: 'start', name: 'Replacement start', rootStep: true, next: 'replacement' },
        { id: 'replacement', name: 'Replacement' },
      ]);
      const beforePreview = history.getView();
      const previewed = await history.previewReplacement({
        profile: profile({ tokens: { 'canvas.background': '#f1f5f9' } }),
        workflow: replacementWorkflow,
        design: design(),
      });
      expect(previewed.ok).toBe(true);
      if (!previewed.ok) throw new Error('Expected valid replacement preview to succeed.');
      expect(previewed.preview.snapshot.state.workflow.steps.map(step => step.id))
        .toEqual(['start', 'replacement']);
      expect(previewed.preview.diagnostics).toBe(previewed.preview.snapshot.scene.diagnostics);
      expect(history.getView()).toBe(beforePreview);
      expect(workspace.getView().snapshot).toBe(beforePreview.snapshot);
      expect(status?.textContent).toBe('Clean');
      const reconstructedPreview = Object.freeze({
        snapshot: previewed.preview.snapshot,
        diagnostics: previewed.preview.diagnostics,
      });
      const unauthorized = await history.replace(reconstructedPreview);
      expect(unauthorized.ok).toBe(false);
      expect(unauthorized.view).toBe(beforePreview);
      expect(history.getView()).toBe(beforePreview);

      const replaced = requireHistorySuccess(await history.replace(previewed.preview));
      expect(replaced.snapshot).toBe(previewed.preview.snapshot);
      expect(replaced.revision).toBe(beforePreview.revision + 1);
      expect(replaced.dirty).toBe(true);
      expect(replaced.undoDepth).toBe(beforePreview.undoDepth + 1);
      expect(workspace.getView().snapshot).toBe(previewed.preview.snapshot);
      expect(composition.getView()?.activeWorkflowPath).toEqual(['history-preview']);
      expect(status?.textContent).toBe('Unsaved changes');
      const previewMadeStale = await history.previewReplacement({
        profile: profile(),
        workflow: workflow(),
        design: design(),
      });
      expect(previewMadeStale.ok).toBe(true);
      if (!previewMadeStale.ok) throw new Error('Expected a second valid replacement preview.');
      const restored = requireHistorySuccess(await history.undo());
      expect(restored.snapshot).toBe(beforePreview.snapshot);
      const staleReplacement = await history.replace(previewMadeStale.preview);
      expect(staleReplacement.ok).toBe(false);
      expect(staleReplacement.view).toBe(restored);
      const childAfterUndo = workspace.enterSubworkflow({
        workflowPath: ['history-preview'],
        nodeId: 'start',
      });
      expect(childAfterUndo.activeWorkflowPath).toEqual(['history-preview', 'child']);
      const differentRootWorkflow = Object.freeze({
        ...workflow([{ id: 'new-start', name: 'New start', rootStep: true }]),
        id: 'replacement-root',
      });
      const differentRootPreview = await history.previewReplacement({
        profile: profile(),
        workflow: differentRootWorkflow,
        design: design('replacement-root'),
      });
      expect(differentRootPreview.ok).toBe(true);
      if (!differentRootPreview.ok) throw new Error('Expected a different-root preview.');
      requireHistorySuccess(await history.replace(differentRootPreview.preview));
      expect(composition.getView()?.activeWorkflowPath).toEqual(['replacement-root']);
    } finally {
      workspace.dispose();
      history.dispose();
      container.remove();
    }
  });

  test('[P0] exposes complete selected conflict traces while the canvas retains each deterministic winner (AC-3)', async () => {
    const { history, workspace, container } = await createOpenedWorkspace(conflictingProfile());
    try {
      const initial = history.getView();
      const node = initial.snapshot.scene.nodes.find(candidate => candidate.sourceStep.id === 'start');
      expect(node).toBeDefined();
      if (node === undefined) throw new Error('Expected conflicted start node.');
      const nodeDiagnostic = initial.diagnostics.find(diagnostic =>
        diagnostic.code === 'DESIGNER_NODE_RULE_MULTI_MATCH'
        && diagnostic.sourceStepIdentity === 'start');
      expect(nodeDiagnostic).toBeDefined();
      if (nodeDiagnostic === undefined) throw new Error('Expected node-rule conflict diagnostic.');
      const nodeTrace = {
        precedence: ['priority:desc', 'specificity:desc', 'declarationIndex:asc', 'ruleId:asc'],
        matches: [
          { ruleId: 'node-winner', matcherKind: 'simple', priority: 50, specificity: 2, declarationIndex: 0, outcome: 'matched' },
          { ruleId: 'node-runner-up', matcherKind: 'simple', priority: 50, specificity: 1, declarationIndex: 1, outcome: 'matched' },
        ],
        winner: { ruleId: 'node-winner', matcherKind: 'simple', priority: 50, specificity: 2, declarationIndex: 0, outcome: 'matched' },
      };

      const beforeNodeSelection = history.getView();
      const nodeSelected = history.setSelection(nodeSelection('start'));
      expect(nodeSelected.revision).toBe(beforeNodeSelection.revision);
      expect(nodeSelected.dirty).toBe(beforeNodeSelection.dirty);
      expect(nodeSelected.undoDepth).toBe(beforeNodeSelection.undoDepth);
      expect(nodeSelected.inspection?.kind).toBe('node-rule');
      if (nodeSelected.inspection?.kind !== 'node-rule') throw new Error('Expected node inspection.');
      expect(nodeSelected.inspection.visual).toBe(node);
      expect(nodeSelected.inspection.diagnostic).toBe(nodeDiagnostic);
      expect(nodeSelected.inspection.trace).toBe(nodeDiagnostic.safeDetails);
      expect(nodeSelected.inspection.trace).toEqual(nodeTrace);
      expect(nodeSelected.inspection.visual.classification).toEqual({
        shapeId: 'action', semanticRole: 'winner',
      });
      expect(nodeSelected.inspection.visual.shape).toMatchObject({ id: 'action', kind: 'hexagon' });

      const route = nodeSelected.snapshot.scene.routes.find(candidate =>
        candidate.source.id === 'start' && candidate.target.id === 'done');
      expect(route).toBeDefined();
      if (route === undefined) throw new Error('Expected conflicted route.');
      const routeDiagnostic = nodeSelected.diagnostics.find(diagnostic =>
        diagnostic.code === 'DESIGNER_CONNECTIVITY_RULE_MULTI_MATCH'
        && diagnostic.routeId === route.id);
      expect(routeDiagnostic).toBeDefined();
      if (routeDiagnostic === undefined) throw new Error('Expected connectivity conflict diagnostic.');
      const routeTrace = {
        precedence: ['priority:desc', 'endpointSpecificity:desc', 'declarationIndex:asc', 'ruleId:asc'],
        matches: [
          { ruleId: 'connection-winner', priority: 20, endpointSpecificity: 2, declarationIndex: 0, outcome: 'matched' },
          { ruleId: 'connection-runner-up', priority: 20, endpointSpecificity: 1, declarationIndex: 1, outcome: 'matched' },
        ],
        winner: { ruleId: 'connection-winner', priority: 20, endpointSpecificity: 2, declarationIndex: 0, outcome: 'matched' },
      };

      const routeSelected = history.setSelection(routeSelection(route.id));
      expect(routeSelected.revision).toBe(nodeSelected.revision);
      expect(routeSelected.dirty).toBe(nodeSelected.dirty);
      expect(routeSelected.undoDepth).toBe(nodeSelected.undoDepth);
      expect(routeSelected.inspection?.kind).toBe('connectivity');
      if (routeSelected.inspection?.kind !== 'connectivity') throw new Error('Expected route inspection.');
      expect(routeSelected.inspection.visual).toBe(route);
      expect(routeSelected.inspection.diagnostic).toBe(routeDiagnostic);
      expect(routeSelected.inspection.trace).toBe(route.connectionTrace);
      expect(routeSelected.inspection.trace).toEqual(routeTrace);
      expect(routeDiagnostic.safeDetails).toEqual(routeTrace);
      expect(routeSelected.inspection.visual.connectionAppearance).toEqual(appearance('#2563eb', 'bezier'));
      expect(routeSelected.diagnostics).toBe(routeSelected.snapshot.scene.diagnostics);
      expect(workspace.getView().snapshot).toBe(routeSelected.snapshot);

      const pendingThemed = history.applyProfile(conflictingProfile({
        activeThemeId: 'brand',
        themes: { brand: { parentId: 'light', tokens: { 'canvas.background': '#f8fafc' } } },
      }), { kind: 'connectivity', workflowPath: ['history-preview'], routeId: route.id });
      await Promise.resolve();
      const selectedWhilePending = history.setSelection(nodeSelection('start'));
      const themed = requireHistorySuccess(await pendingThemed);
      expect(themed.snapshot.state.selection).toBe(selectedWhilePending.snapshot.state.selection);
      expect(themed.inspection?.kind).toBe('node-rule');
      const undone = requireHistorySuccess(await history.undo());
      expect(undone.snapshot).toBe(initial.snapshot);
      expect(undone.inspection).toBeNull();
      const redone = requireHistorySuccess(await history.redo());
      expect(redone.snapshot).toBe(themed.snapshot);
      expect(redone.inspection?.kind).toBe('node-rule');
      if (redone.inspection?.kind !== 'node-rule') {
        throw new Error('Expected canonical node inspection after redo.');
      }
      const currentNode = redone.snapshot.scene.nodes.find(candidate =>
        candidate.id === 'start' && candidate.workflowPath.join('/') === 'history-preview');
      expect(currentNode).toBeDefined();
      expect(redone.inspection.visual).toBe(currentNode);
      expect(redone.inspection.trace).toBe(redone.inspection.diagnostic.safeDetails);
      expect(redone.inspection.trace).toEqual(nodeTrace);
    } finally {
      workspace.dispose();
      history.dispose();
      container.remove();
    }
  });
});
