// @vitest-environment jsdom
/// <reference lib="dom" />
import { describe, expect, test } from 'vitest';

import {
  compile,
  compileDesignerProfile,
  type CompiledDesignerProfile,
  type DesignerDiagnostic,
  type DesignerRegistration,
  type WorkflowDefinition,
  type WorkflowDesign,
  type WorkflowRendererNode,
  type WorkflowRendererRoute,
  type WorkflowRendererScene,
  type WorkflowStep,
} from '@beehexa/workflow-designer-core';
import * as playground from '../index.js';

type Row = Readonly<Record<string, unknown>>;
interface TestStep extends WorkflowStep {
  readonly id: string;
  readonly name: string;
  readonly subWorkflowId?: string;
}


type StudioFocus =
  | Readonly<{ kind: 'theme' }>
  | Readonly<{ kind: 'shape' | 'node-rule' | 'content'; workflowPath: readonly string[]; nodeId: string }>
  | Readonly<{ kind: 'connectivity'; workflowPath: readonly string[]; routeId: string }>;

type StudioPreview =
  | Readonly<{ kind: 'theme'; value: WorkflowRendererScene['theme'] }>
  | Readonly<{ kind: 'shape' | 'node-rule' | 'content'; value: WorkflowRendererNode }>
  | Readonly<{ kind: 'connectivity'; value: WorkflowRendererRoute }>;

type StudioTrace =
  | Readonly<{ kind: 'node-rule'; value: Row }>
  | Readonly<{ kind: 'connectivity'; value: WorkflowRendererRoute['connectionTrace'] }>
  | Readonly<{ kind: 'content'; value: WorkflowRendererNode['content']['trace'] }>
  | null;

type ResolvedSnapshot = Readonly<{
  state: Readonly<{
    profile: CompiledDesignerProfile;
    workflow: WorkflowDefinition;
    design: WorkflowDesign;
    diagnostics: readonly DesignerDiagnostic[];
  }>;
  scene: WorkflowRendererScene;
}>;

type StudioView = Readonly<{
  revision: number;
  activeProfile: CompiledDesignerProfile;
  snapshot: ResolvedSnapshot;
  focus: StudioFocus;
  preview: StudioPreview;
  trace: StudioTrace;
  diagnostics: readonly DesignerDiagnostic[];
}>;

type StudioTransition =
  | Readonly<{ ok: true; view: StudioView }>
  | Readonly<{ ok: false; view: StudioView; diagnostics: readonly DesignerDiagnostic[] }>;

type ProfileStudioSession = Readonly<{
  open: () => Promise<StudioTransition>;
  getView: () => StudioView | null;
  setFocus: (focus: StudioFocus) => StudioView;
  applyProfile: (candidateProfile: unknown, focus: StudioFocus) => Promise<StudioTransition>;
}>;

type CreateProfileStudioSession = (options: Readonly<{
  profile: unknown;
  workflow: WorkflowDefinition;
  design: WorkflowDesign;
  registrations: readonly DesignerRegistration[];
  initialFocus: StudioFocus;
}>) => ProfileStudioSession;

type WorkspaceDestinationId =
  | 'workbench'
  | 'workflow-composer'
  | 'theme-studio'
  | 'shape-studio'
  | 'node-rule-studio'
  | 'connectivity-studio'
  | 'content-preview'
  | 'import-export'
  | 'storage'
  | 'diagnostics'
  | 'guidelines';

type WorkspaceView = Readonly<{
  destination: WorkspaceDestinationId;
  toolbarMode: 'expanded' | 'collapsed';
  canvasMode: 'full' | 'single-level-navigation';
  activeWorkflowPath: readonly string[];
  snapshot: ResolvedSnapshot;
}>;

type WorkspaceMount = Readonly<{
  getView: () => WorkspaceView;
  navigate: (destination: WorkspaceDestinationId) => WorkspaceView;
  setViewportWidth: (width: number) => WorkspaceView;
  enterSubworkflow: (owner: Readonly<{ workflowPath: readonly string[]; nodeId: string }>) => WorkspaceView;
  leaveSubworkflow: () => WorkspaceView;
  dispose: () => void;
}>;

type MountPlaygroundWorkspace = (options: Readonly<{
  container: HTMLElement;
  studioSession: ProfileStudioSession;
  compositionSession: Readonly<{
    getView: () => Readonly<{
      snapshot: ResolvedSnapshot;
      activeWorkflowPath: readonly string[];
    }> | null;
    enterSubworkflow: (owner: Readonly<{ workflowPath: readonly string[]; nodeId: string }>) => unknown;
    leaveSubworkflow: () => unknown;
  }>;
  historySession: playground.PlaygroundWorkspaceHistorySession<TestStep>;
  renderers: playground.PlaygroundWorkspaceRendererOptions<TestStep>;
  initialDestination?: WorkspaceDestinationId;
  initialViewportWidth: number;
}>) => WorkspaceMount;

/** This suite proves navigation and coordination, not painting: the canvas mounts an inert renderer. */
const inertRenderers: playground.PlaygroundWorkspaceRendererOptions<TestStep> = Object.freeze({
  adapters: Object.freeze({
    vanilla: Object.freeze({ mode: 'vanilla' as const, mount: () => Object.freeze({ dispose: () => undefined }) }),
  }),
  initialMode: 'vanilla',
});

const requireCreateStudioSession = (): CreateProfileStudioSession => {
  const candidate = (playground as Readonly<Record<string, unknown>>)
    .createPlaygroundProfileStudioSession;
  expect(candidate, 'Story 2.4 public profile-studio session factory').toBeTypeOf('function');
  return candidate as CreateProfileStudioSession;
};

const requireMountWorkspace = (): MountPlaygroundWorkspace => {
  const candidate = (playground as Readonly<Record<string, unknown>>)
    .mountPlaygroundWorkspace;
  expect(candidate, 'Story 2.4 public accessible workspace shell').toBeTypeOf('function');
  return candidate as MountPlaygroundWorkspace;
};

const shape = (geometry: 'rectangle' | 'hexagon' = 'rectangle', contentKey?: string): Row => ({
  geometry,
  sizing: { mode: 'fixed', width: 220, height: 80 },
  ...(contentKey === undefined ? {} : { contentKey }),
});

const profile = (overrides: Row = {}): Row => ({
  schemaVersion: 1,
  metadata: { id: 'story-2-4', name: 'Profile studios' },
  activeThemeId: 'light',
  themes: {},
  tokens: {},
  fallbackContentKey: 'global-card',
  shapes: { default: shape(), unknown: shape(), action: shape('hexagon', 'shape-card') },
  nodeRules: [],
  connectivityRules: [],
  canvas: {},
  sampleWorkflows: [],
  ...overrides,
});

const workflow = (): WorkflowDefinition<TestStep> => ({
  id: 'studio-preview',
  name: 'Studio preview',
  steps: [
    { id: 'start', name: 'Start', rootStep: true, type: 'TASK', provider: 'hexasync', next: 'nested' },
    { id: 'nested', name: 'Nested', subWorkflowId: 'child-flow', next: 'done' },
    { id: 'done', name: 'Done' },
  ],
  subWorkflows: [{
    id: 'child-flow',
    name: 'Child flow',
    steps: [
      { id: 'child-start', name: 'Child start', rootStep: true, next: 'child-done' },
      { id: 'child-done', name: 'Child done' },
    ],
  }],
});

const design = (): WorkflowDesign => ({
  schemaVersion: 1,
  workflowPath: ['studio-preview'],
  nodes: {},
  edges: {},
  viewport: { x: 0, y: 0, width: 1_280, height: 720, scale: 1 },
});

const registrations: readonly DesignerRegistration[] = Object.freeze([Object.freeze({
  hostId: 'story-2-4',
  routeId: 'studio-preview',
  protocolVersion: 1,
  adapter: Object.freeze({
    id: 'story-2-4-adapter',
    protocolVersion: 1,
    capabilities: Object.freeze([]),
  }),
})]);

const requireStudioSuccess = (transition: StudioTransition): StudioView => {
  expect(transition.ok, transition.ok ? undefined : JSON.stringify(transition.diagnostics)).toBe(true);
  if (!transition.ok) throw new Error('Expected a successful studio transition.');
  return transition.view;
};

const nodeFor = (scene: WorkflowRendererScene, nodeId: string): WorkflowRendererNode => {
  const node = scene.nodes.find(candidate => candidate.sourceStep.id === nodeId);
  expect(node, `scene node ${nodeId}`).toBeDefined();
  if (node === undefined) throw new Error(`Missing scene node ${nodeId}.`);
  return node;
};

const assertCanonicalStudioView = async (view: StudioView): Promise<void> => {
  const result = await compile({
    profile: view.activeProfile,
    workflow: view.snapshot.state.workflow,
    design: view.snapshot.state.design,
    registrations,
  });
  expect(result.ok, JSON.stringify(result.diagnostics)).toBe(true);
  if (!result.ok) throw new Error('Expected canonical profile compilation to succeed.');
  expect(view.snapshot.scene.theme).toEqual(result.scene.theme);
  expect(view.snapshot.scene.nodes).toEqual(result.scene.nodes);
  expect(view.snapshot.scene.routes).toEqual(result.scene.routes);
  expect(view.diagnostics).toEqual(result.diagnostics);
  expect(view.snapshot.state.profile).toBe(view.activeProfile);
  expect(view.diagnostics).toBe(view.snapshot.scene.diagnostics);
  expect(view.snapshot.state.diagnostics).toBe(view.snapshot.scene.diagnostics);

  if (view.preview.kind === 'theme') {
    expect(view.preview.value).toBe(view.snapshot.scene.theme);
    expect(view.trace).toBeNull();
    return;
  }
  if (view.preview.kind === 'connectivity') {
    expect(view.focus.kind).toBe('connectivity');
    if (view.focus.kind !== 'connectivity') throw new Error('Connectivity preview requires connectivity focus.');
    const focus = view.focus;
    expect(view.preview.value).toBe(view.snapshot.scene.routes.find(route => route.id === focus.routeId));
    expect(view.trace?.kind).toBe('connectivity');
    if (view.trace?.kind === 'connectivity') {
      expect(view.trace.value).toBe(view.preview.value.connectionTrace);
    }
    return;
  }
  expect(view.focus.kind === 'theme' || view.focus.kind === 'connectivity').toBe(false);
  if (view.focus.kind === 'theme' || view.focus.kind === 'connectivity') {
    throw new Error('Node preview requires a node-addressed focus.');
  }
  const focus = view.focus;
  expect(view.preview.value).toBe(nodeFor(view.snapshot.scene, focus.nodeId));
  if (view.preview.kind === 'node-rule') {
    const provenance = view.diagnostics.find(diagnostic =>
      diagnostic.code === 'DESIGNER_NODE_RULE_MULTI_MATCH'
      && diagnostic.sourceStepIdentity === focus.nodeId)?.safeDetails;
    expect(provenance).toBeDefined();
    expect(view.trace?.kind).toBe('node-rule');
    if (view.trace?.kind === 'node-rule') expect(view.trace.value).toBe(provenance);
  } else if (view.preview.kind === 'content') {
    expect(view.trace?.kind).toBe('content');
    if (view.trace?.kind === 'content') expect(view.trace.value).toBe(view.preview.value.content.trace);
  } else {
    expect(view.trace).toBeNull();
  }
};

const destinationLabels = [
  'Workbench',
  'Workflow Composer',
  'Theme Studio',
  'Shape Studio',
  'Node Rule Studio',
  'Connectivity Studio',
  'Content Preview',
  'Import/Export',
  'Storage',
  'Diagnostics',
  'Guidelines',
] as const;

const elementsByRole = (container: ParentNode, role: string): readonly HTMLElement[] =>
  Array.from(container.querySelectorAll<HTMLElement>(`[role="${role}"]`));

// RED: activate one scenario at a time after preserving its missing-public-contract failure.
describe('Story 2.4 — configure the profile through dedicated studios', () => {
  test('[P0] publishes focused canonical previews, traces, and diagnostics atomically while invalid profile edits retain the last valid active view (AC-2)', async () => {
    // Given one open session over a valid committed profile and canonical sample workflow.
    const createStudioSession = requireCreateStudioSession();
    const baseProfile = profile();
    const sourceWorkflow = workflow();
    const sourceDesign = design();
    const sourceRegistrations: Array<{
      hostId: string;
      routeId: string;
      protocolVersion: number;
      adapter: { id: string; protocolVersion: number; capabilities: string[] };
    }> = [{
      hostId: 'story-2-4',
      routeId: 'studio-preview',
      protocolVersion: 1,
      adapter: { id: 'story-2-4-adapter', protocolVersion: 1, capabilities: [] },
    }];
    const session = createStudioSession({
      profile: baseProfile,
      workflow: sourceWorkflow,
      design: sourceDesign,
      registrations: sourceRegistrations,
      initialFocus: { kind: 'theme' },
    });
    const mutableSourceSteps = sourceWorkflow.steps as TestStep[];
    mutableSourceSteps.push({ id: 'caller-mutated', name: 'Caller mutated' });
    const mutableSourceViewport = sourceDesign.viewport as { x: number };
    mutableSourceViewport.x = 99;
    sourceRegistrations[0]!.protocolVersion = 999;
    let view = requireStudioSuccess(await session.open());
    expect(view.revision).toBe(0);
    expect(view.snapshot.state.workflow).not.toBe(sourceWorkflow);
    expect(view.snapshot.state.workflow.steps.some(step => step.id === 'caller-mutated')).toBe(false);
    expect(view.snapshot.state.design).not.toBe(sourceDesign);
    expect(view.snapshot.state.design.viewport?.x).toBe(0);
    await assertCanonicalStudioView(view);
    // When focused candidate profiles are admitted through theme, rule, connectivity, and content studios.

    const themed = profile({
      activeThemeId: 'brand',
      themes: { brand: { parentId: 'light', tokens: { 'canvas.background': '#f8fafc', 'node.radius': 12 } } },
    });
    view = requireStudioSuccess(await session.applyProfile(themed, { kind: 'theme' }));
    expect(view.revision).toBe(1);
    expect(view.preview).toMatchObject({ kind: 'theme', value: { id: 'brand' } });
    await assertCanonicalStudioView(view);
    view = requireStudioSuccess(await session.applyProfile(themed, {
      kind: 'shape', workflowPath: ['studio-preview'], nodeId: 'start',
    }));
    expect(view.revision).toBe(2);
    expect(view.preview.kind).toBe('shape');
    if (view.preview.kind === 'shape') {
      expect(view.preview.value.shape).toBe(nodeFor(view.snapshot.scene, 'start').shape);
    }
    await assertCanonicalStudioView(view);
    const shapeSnapshot = view.snapshot;
    view = session.setFocus({ kind: 'theme' });
    expect(view.revision).toBe(2);
    expect(view.snapshot).toBe(shapeSnapshot);
    const refocusedView = view;
    expect(() => session.setFocus({
      kind: 'shape', workflowPath: ['studio-preview'], nodeId: 'missing',
    })).toThrow('does not exist');
    expect(session.getView()).toBe(refocusedView);


    const classified = profile({
      nodeRules: [
        { id: 'specific-winner', enabled: true, priority: 50, matcher: { id: 'start', type: 'TASK' }, result: { shapeId: 'action', contentKey: 'winner-card' } },
        { id: 'provider-runner-up', enabled: true, priority: 50, matcher: { provider: 'hexasync' }, result: { shapeId: 'default' } },
      ],
    });
    view = requireStudioSuccess(await session.applyProfile(classified, {
      kind: 'node-rule', workflowPath: ['studio-preview'], nodeId: 'start',
    }));
    expect(view.revision).toBe(3);
    expect(view.preview).toMatchObject({
      kind: 'node-rule',
      value: { classification: { shapeId: 'action', contentKey: 'winner-card' } },
    });
    expect(view.trace).toMatchObject({
      kind: 'node-rule',
      value: { winner: { ruleId: 'specific-winner' } },
    });
    expect(view.diagnostics).toContainEqual(expect.objectContaining({
      code: 'DESIGNER_NODE_RULE_MULTI_MATCH',
      sourceStepIdentity: 'start',
    }));
    await assertCanonicalStudioView(view);

    const connected = profile({
      nodeRules: classified.nodeRules,
      connectivityRules: [{
        id: 'studio-connection',
        enabled: true,
        priority: 20,
        selector: { sourceShapeId: 'action' },
        appearance: {
          color: '#2563eb',
          edge: { path: 'bezier', stroke: 'solid' },
          marker: { form: 'diamond', placement: 'end' },
          sourceHandle: { form: 'pill' },
          targetHandle: { form: 'triangle' },
        },
      }],
    });
    const routeId = view.snapshot.scene.routes.find(route =>
      route.workflowPath.length === 1
      && route.workflowPath[0] === 'studio-preview'
      && route.source.id === 'start')?.id;
    expect(routeId).toBeDefined();
    if (routeId === undefined) throw new Error('Expected one preview route.');
    view = requireStudioSuccess(await session.applyProfile(connected, {
      kind: 'connectivity', workflowPath: ['studio-preview'], routeId,
    }));
    expect(view.revision).toBe(4);
    expect(view.preview.kind).toBe('connectivity');
    if (view.preview.kind === 'connectivity') {
      expect(view.preview.value.connectionTrace.winner?.ruleId).toBe('studio-connection');
      expect(view.trace).toEqual({ kind: 'connectivity', value: view.preview.value.connectionTrace });
    }
    expect(view.diagnostics).toBe(view.snapshot.scene.diagnostics);

    const contentProfile = profile({
      fallbackContentKey: 'updated-global-card',
      nodeRules: connected.nodeRules,
      connectivityRules: connected.connectivityRules,
    });
    view = requireStudioSuccess(await session.applyProfile(contentProfile, {
      kind: 'content', workflowPath: ['studio-preview'], nodeId: 'done',
    }));
    expect(view.revision).toBe(5);
    expect(view.preview.kind).toBe('content');
    if (view.preview.kind === 'content') {
      expect(view.preview.value.content.trace.selectedKey).toBe('updated-global-card');
      expect(view.trace).toEqual({ kind: 'content', value: view.preview.value.content.trace });
    }
    await assertCanonicalStudioView(view);
    // Then one invalid shape candidate reports its canonical location without replacing any active identity.

    const lastValidView = view;
    const invalid = profile({
      shapes: { default: shape(), unknown: shape(), action: { geometry: 'star', sizing: { mode: 'fixed', width: 220, height: 80 } } },
    });
    expect(() => compileDesignerProfile(invalid)).toThrow(expect.objectContaining({
      code: 'DESIGNER_PROFILE_SHAPE_GEOMETRY_UNSUPPORTED',
      path: '$["shapes"]["action"]["geometry"]',
    }));
    const rejected = await session.applyProfile(invalid, {
      kind: 'shape', workflowPath: ['studio-preview'], nodeId: 'start',
    });
    expect(rejected.ok).toBe(false);
    if (rejected.ok) throw new Error('Expected invalid profile candidate to be rejected.');
    expect(rejected.view).toBe(lastValidView);
    expect(session.getView()).toBe(lastValidView);
    expect(rejected.view.activeProfile).toBe(lastValidView.activeProfile);
    expect(rejected.view.snapshot).toBe(lastValidView.snapshot);
    expect(rejected.view.preview).toBe(lastValidView.preview);
    expect(rejected.view.trace).toBe(lastValidView.trace);
    expect(rejected.view.diagnostics).toBe(lastValidView.diagnostics);
    expect(rejected.diagnostics).toContainEqual(expect.objectContaining({
      code: 'DESIGNER_PROFILE_SHAPE_GEOMETRY_UNSUPPORTED',
      phase: 'profile',
      sourcePath: ['$["shapes"]["action"]["geometry"]'],
    }));

    const queuedFirstProfile = profile({
      activeThemeId: 'queued-first',
      themes: { 'queued-first': { parentId: 'light', tokens: { 'node.radius': 8 } } },
    });
    const queuedSuccessorProfile = profile({
      activeThemeId: 'queued-successor',
      themes: { 'queued-successor': { parentId: 'light', tokens: { 'node.radius': 16 } } },
    });
    const firstPromise = session.applyProfile(queuedFirstProfile, { kind: 'theme' });
    const rejectedPromise = session.applyProfile(invalid, {
      kind: 'shape', workflowPath: ['studio-preview'], nodeId: 'start',
    });
    const successorPromise = session.applyProfile(queuedSuccessorProfile, { kind: 'theme' });
    const [firstTransition, rejectedTransition, successorTransition] = await Promise.all([
      firstPromise,
      rejectedPromise,
      successorPromise,
    ]);
    const firstQueuedView = requireStudioSuccess(firstTransition);
    expect(firstQueuedView.revision).toBe(6);
    expect(rejectedTransition.ok).toBe(false);
    if (rejectedTransition.ok) throw new Error('Expected queued invalid profile candidate to be rejected.');
    expect(rejectedTransition.view).toBe(firstQueuedView);
    const successorView = requireStudioSuccess(successorTransition);
    expect(successorView.revision).toBe(7);
    expect(successorView.activeProfile.activeThemeId).toBe('queued-successor');
    expect(session.getView()).toBe(successorView);
    await assertCanonicalStudioView(firstQueuedView);
    await assertCanonicalStudioView(successorView);

    const aliasedCandidate: Record<string, unknown> = { ...profile() };
    const aliasedPath = ['studio-preview'];
    const aliasedFocus: {
      kind: 'content';
      workflowPath: string[];
      nodeId: string;
    } = {
      kind: 'content',
      workflowPath: aliasedPath,
      nodeId: 'done',
    };
    const aliasedPromise = session.applyProfile(aliasedCandidate, aliasedFocus);
    aliasedCandidate.activeThemeId = 'caller-mutated';
    aliasedPath[0] = 'caller-mutated';
    aliasedFocus.nodeId = 'caller-mutated';
    const aliasedView = requireStudioSuccess(await aliasedPromise);
    expect(aliasedView.revision).toBe(8);
    expect(aliasedView.focus).toEqual({
      kind: 'content',
      workflowPath: ['studio-preview'],
      nodeId: 'done',
    });
    expect(aliasedView.activeProfile.activeThemeId).toBe('light');

    const staleRejected = await session.applyProfile(profile(), {
      kind: 'content',
      workflowPath: ['studio-preview'],
      nodeId: 'removed-or-stale',
    });
    expect(staleRejected.ok).toBe(false);
    if (staleRejected.ok) throw new Error('Expected stale focus to reject the candidate publication.');
    expect(staleRejected.view).toBe(aliasedView);
    expect(session.getView()).toBe(aliasedView);
  });

  test('contains initial compile failures and preserves canonical theme inheritance details with no fallback view', async () => {
    const createStudioSession = requireCreateStudioSession();
    const invalidDesign = {
      ...design(),
      viewport: { x: 0, y: 0, zoom: 1 },
    };
    const invalidDesignSession = createStudioSession({
      profile: profile(),
      workflow: workflow(),
      design: invalidDesign as unknown as WorkflowDesign,
      registrations,
      initialFocus: { kind: 'theme' },
    });
    const compileRejected = await invalidDesignSession.open();
    expect(compileRejected.ok).toBe(false);
    if (compileRejected.ok) throw new Error('Expected invalid committed design to reject initial compilation.');
    expect(compileRejected.view).toBeNull();
    expect(invalidDesignSession.getView()).toBeNull();
    expect(compileRejected.diagnostics).toContainEqual(expect.objectContaining({
      code: 'DESIGNER_PLAYGROUND_PROFILE_COMPILE_FAILED',
      phase: 'profile',
    }));

    const inheritanceSession = createStudioSession({
      profile: profile({
        activeThemeId: 'alpha',
        themes: {
          alpha: { parentId: 'beta' },
          beta: { parentId: 'alpha' },
        },
      }),
      workflow: workflow(),
      design: design(),
      registrations,
      initialFocus: { kind: 'theme' },
    });
    const inheritanceRejected = await inheritanceSession.open();
    expect(inheritanceRejected.ok).toBe(false);
    if (inheritanceRejected.ok) throw new Error('Expected cyclic theme inheritance to reject opening.');
    expect(inheritanceRejected.view).toBeNull();
    expect(inheritanceSession.getView()).toBeNull();
    expect(inheritanceRejected.diagnostics).toContainEqual(expect.objectContaining({
      code: 'DESIGNER_PROFILE_THEME_INHERITANCE_CYCLE',
      sourcePath: ['$[\"themes\"][\"beta\"][\"parentId\"]'],
      safeDetails: {
        involvedThemeIds: ['alpha', 'beta'],
        inheritancePath: ['alpha', 'beta', 'alpha'],
      },
    }));
    const inheritanceDetails = inheritanceRejected.diagnostics[0]?.safeDetails;
    expect(Object.isFrozen(inheritanceDetails)).toBe(true);
    expect(Object.isFrozen(inheritanceDetails?.involvedThemeIds)).toBe(true);
    expect(Object.isFrozen(inheritanceDetails?.inheritancePath)).toBe(true);
  });

  test('resolves duplicate local node IDs by workflow path and leaves single-match node-rule provenance null', async () => {
    const createStudioSession = requireCreateStudioSession();
    const scopedWorkflow: WorkflowDefinition<TestStep> = {
      id: 'scoped-root',
      name: 'Scoped root',
      steps: [
        { id: 'owner-a', name: 'Owner A', rootStep: true, subWorkflowId: 'child-a' },
        { id: 'owner-b', name: 'Owner B', subWorkflowId: 'child-b' },
      ],
      subWorkflows: [
        {
          id: 'child-a',
          name: 'Child A',
          steps: [{ id: 'shared', name: 'Shared A', rootStep: true }],
        },
        {
          id: 'child-b',
          name: 'Child B',
          steps: [{ id: 'shared', name: 'Shared B', rootStep: true }],
        },
      ],
    };
    const scopedDesign: WorkflowDesign = {
      ...design(),
      workflowPath: ['scoped-root'],
    };
    const session = createStudioSession({
      profile: profile({
        nodeRules: [{
          id: 'single-shared-rule',
          enabled: true,
          priority: 10,
          matcher: { id: 'shared' },
          result: { shapeId: 'action' },
        }],
      }),
      workflow: scopedWorkflow,
      design: scopedDesign,
      registrations,
      initialFocus: {
        kind: 'node-rule',
        workflowPath: ['scoped-root', 'child-a'],
        nodeId: 'shared',
      },
    });
    const first = requireStudioSuccess(await session.open());
    expect(first.preview.kind).toBe('node-rule');
    if (first.preview.kind !== 'node-rule') throw new Error('Expected node-rule preview.');
    expect(first.preview.value.workflowPath).toEqual(['scoped-root', 'child-a']);
    const firstScopedNode = first.snapshot.scene.nodes.find(node =>
      node.workflowPath.join('/') === 'scoped-root/child-a' && node.id === 'shared');
    expect(first.preview.value).toBe(firstScopedNode);
    expect(first.trace).toBeNull();

    const second = session.setFocus({
      kind: 'node-rule',
      workflowPath: ['scoped-root', 'child-b'],
      nodeId: 'shared',
    });
    expect(second.revision).toBe(first.revision);
    expect(second.snapshot).toBe(first.snapshot);
    expect(second.preview.kind).toBe('node-rule');
    if (second.preview.kind !== 'node-rule') throw new Error('Expected node-rule preview.');
    expect(second.preview.value.workflowPath).toEqual(['scoped-root', 'child-b']);
    const secondScopedNode = second.snapshot.scene.nodes.find(node =>
      node.workflowPath.join('/') === 'scoped-root/child-b' && node.id === 'shared');
    expect(second.preview.value).toBe(secondScopedNode);
    expect(second.preview.value).not.toBe(first.preview.value);
    expect(second.trace).toBeNull();
  });

  test('[P1] exposes all workspace destinations and collapses toolbars before the canvas while nested navigation stays one level at a time (AC-1, AC-3)', async () => {
    // Given one workspace shell composed from the existing profile and workflow sessions.
    const createStudioSession = requireCreateStudioSession();
    const mountWorkspace = requireMountWorkspace();
    const createCompositionSession = (playground as Readonly<Record<string, unknown>>)
      .createSampleWorkflowCompositionSession as ((options: Row) => Readonly<{
        open: () => Promise<Readonly<{ ok: boolean }>>;
        getView: () => Row | null;
        apply: (edit: Row) => Promise<Readonly<{ ok: boolean; view: Row | null }>>;
        enterSubworkflow: (owner: Readonly<{ workflowPath: readonly string[]; nodeId: string }>) => unknown;
        leaveSubworkflow: () => unknown;
      }>);
    expect(createCompositionSession).toBeTypeOf('function');

    const studioSession = createStudioSession({
      profile: profile(),
      workflow: workflow(),
      design: design(),
      registrations,
      initialFocus: { kind: 'theme' },
    });
    requireStudioSuccess(await studioSession.open());
    const compositionSession = createCompositionSession({
      profile: compileDesignerProfile(profile()),
      workflow: workflow(),
      design: design(),
      registrations,
    });
    const opened = await compositionSession.open();
    const historySession = playground.createPlaygroundWorkspaceHistorySession<TestStep>({
      profileStudioSession: studioSession as unknown as playground.PlaygroundProfileStudioSession<TestStep>,
      compositionSession: compositionSession as unknown as playground.SampleWorkflowCompositionSession<TestStep>,
    });
    const invalidHost = document.createElement('main');
    expect(() => mountWorkspace({
      container: invalidHost,
      studioSession,
      compositionSession: compositionSession as unknown as Parameters<MountPlaygroundWorkspace>[0]['compositionSession'],
      historySession,
      initialDestination: 'missing' as WorkspaceDestinationId,
      renderers: inertRenderers,
      initialViewportWidth: 1_280,
    })).toThrow('Unknown playground workspace destination');
    expect(invalidHost.childElementCount).toBe(0);

    expect(opened.ok).toBe(true);

    const host = document.createElement('main');
    document.body.append(host);
    const workspace = mountWorkspace({
      container: host,
      studioSession,
      compositionSession: compositionSession as unknown as Parameters<MountPlaygroundWorkspace>[0]['compositionSession'],
      historySession,
      initialDestination: 'workbench',
      renderers: inertRenderers,
      initialViewportWidth: 1_280,
    });

    // When the user changes destinations, narrows the viewport, and enters then leaves one subworkflow.
    try {
      const navigation = elementsByRole(host, 'navigation').find(element =>
        element.getAttribute('aria-label') === 'Playground workspace');
      expect(navigation).toBeDefined();
      const labels = Array.from(navigation?.querySelectorAll('button') ?? [], button => button.textContent?.trim());
      expect(labels).toEqual(destinationLabels);
      const destinationButtons = Array.from(navigation?.querySelectorAll('button') ?? []);
      expect(destinationButtons.filter(button =>
        button.getAttribute('aria-current') === 'page')).toHaveLength(1);
      expect(destinationButtons.find(button =>
        button.getAttribute('aria-current') === 'page')?.textContent).toBe('Workbench');
      expect(elementsByRole(host, 'tabpanel').filter(panel => !panel.hidden)).toHaveLength(1);

      const initialSnapshot = workspace.getView().snapshot;
      const canvas = elementsByRole(host, 'region').find(element =>
        element.getAttribute('aria-label') === 'Workflow canvas');
      expect(canvas).toBeDefined();
      const themeButton = Array.from(navigation?.querySelectorAll('button') ?? [])
        .find(button => button.textContent?.trim() === 'Theme Studio');
      expect(themeButton).toBeDefined();
      themeButton?.focus();
      themeButton?.click();
      expect(document.activeElement).toBe(themeButton);
      let workspaceView = workspace.getView();
      expect(workspaceView.destination).toBe('theme-studio');
      expect(workspaceView.snapshot).toBe(initialSnapshot);
      expect(elementsByRole(host, 'tabpanel').filter(panel => !panel.hidden)).toHaveLength(1);
      expect(elementsByRole(host, 'tabpanel').find(panel => !panel.hidden)?.getAttribute('aria-label'))
        .toBe('Theme Studio');
      expect(destinationButtons.filter(button =>
        button.getAttribute('aria-current') === 'page')).toEqual([themeButton]);
      expect(themeButton?.getAttribute('aria-pressed')).toBe('true');
      expect(destinationButtons.filter(button =>
        button.getAttribute('aria-pressed') === 'true')).toHaveLength(1);
      expect(elementsByRole(host, 'region').find(element =>
        element.getAttribute('aria-label') === 'Workflow canvas')).toBe(canvas);
      workspaceView = workspace.setViewportWidth(720);
      expect(workspaceView.toolbarMode).toBe('collapsed');
      expect(workspaceView.canvasMode).toBe('full');
      expect(elementsByRole(host, 'toolbar')[0]?.getAttribute('aria-expanded')).toBe('false');
      expect(elementsByRole(host, 'region').find(element =>
        element.getAttribute('aria-label') === 'Workflow canvas')).toBe(canvas);
      expect(workspaceView.snapshot).toBe(initialSnapshot);

      workspaceView = workspace.setViewportWidth(480);
      expect(workspaceView.toolbarMode).toBe('collapsed');
      expect(workspaceView.canvasMode).toBe('single-level-navigation');
      expect(elementsByRole(host, 'region').filter(element =>
        element.getAttribute('aria-label')?.startsWith('Workflow level:'))).toHaveLength(1);
      expect(workspaceView.activeWorkflowPath).toEqual(['studio-preview']);

      workspaceView = workspace.enterSubworkflow({
        workflowPath: ['studio-preview'],
        nodeId: 'nested',
      });
      expect(workspaceView.activeWorkflowPath).toEqual(['studio-preview', 'child-flow']);
      expect(elementsByRole(host, 'region').filter(element =>
        element.getAttribute('aria-label')?.startsWith('Workflow level:'))).toHaveLength(1);
      expect(elementsByRole(host, 'region').find(element =>
        element.getAttribute('aria-label') === 'Workflow level: Child flow')).toBeDefined();

      workspaceView = workspace.leaveSubworkflow();
      expect(workspaceView.activeWorkflowPath).toEqual(['studio-preview']);
      expect(elementsByRole(host, 'region').filter(element =>
        element.getAttribute('aria-label')?.startsWith('Workflow level:'))).toHaveLength(1);
      expect(workspaceView.snapshot.state.profile).toBe(initialSnapshot.state.profile);
      expect(workspaceView.snapshot.state.workflow).toBe(initialSnapshot.state.workflow);
      expect(workspaceView.snapshot.state.design).toBe(initialSnapshot.state.design);
      expect(workspaceView.snapshot.scene.nodes).toBe(initialSnapshot.scene.nodes);
      expect(workspaceView.snapshot.scene.routes).toBe(initialSnapshot.scene.routes);
      const published = requireStudioSuccess(await studioSession.applyProfile(profile({
        activeThemeId: 'workspace-refresh',
        themes: {
          'workspace-refresh': { parentId: 'light', tokens: { 'canvas.background': '#ffffff' } },
        },
      }), { kind: 'theme' }));
      workspaceView = workspace.getView();
      expect(workspaceView.snapshot).toBe(published.snapshot);
      expect(workspaceView.snapshot).not.toBe(initialSnapshot);
      expect(workspaceView.activeWorkflowPath).toEqual(['studio-preview']);
      expect(elementsByRole(host, 'region').find(element =>
        element.getAttribute('aria-label') === 'Workflow canvas')).toBe(canvas);
      const compositionTransition = await compositionSession.apply({
        kind: 'addNode',
        workflowPath: ['studio-preview'],
        step: { id: 'workspace-added', name: 'Workspace added' },
      });
      expect(compositionTransition.ok).toBe(true);
      const compositionSnapshot = (compositionTransition.view as Readonly<{
        snapshot: ResolvedSnapshot;
      }> | null)?.snapshot;
      expect(compositionSnapshot).toBeDefined();
      if (compositionSnapshot === undefined) throw new Error('Expected a coordinated composition snapshot.');
      workspaceView = workspace.getView();
      expect(workspaceView.snapshot).toBe(compositionSnapshot);
      expect(workspaceView.snapshot.state.profile).toBe(published.activeProfile);
      expect(nodeFor(workspaceView.snapshot.scene, 'workspace-added')).toBeDefined();

      const republished = requireStudioSuccess(await studioSession.applyProfile(profile({
        activeThemeId: 'workspace-refresh-2',
        themes: {
          'workspace-refresh-2': { parentId: 'light', tokens: { 'node.radius': 20 } },
        },
      }), { kind: 'theme' }));
      expect(republished.snapshot.state.workflow).toBe(compositionSnapshot.state.workflow);
      expect(republished.snapshot.state.design).toBe(compositionSnapshot.state.design);
      expect(nodeFor(republished.snapshot.scene, 'workspace-added')).toBeDefined();
      expect(workspace.getView().snapshot).toBe(republished.snapshot);
      const adoptedCompositionSnapshot = (compositionSession.getView() as Readonly<{
        snapshot: ResolvedSnapshot;
      }> | null)?.snapshot;
      expect(adoptedCompositionSnapshot).toBe(republished.snapshot);
      // Then semantic navigation, responsive precedence, canvas identity, and one-level context are preserved.
    } finally {
      workspace.dispose();
      historySession.dispose();
      host.remove();
    }
  });
});
