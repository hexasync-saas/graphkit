import {
  compile,
  compileDesignerProfile,
  type CompiledDesignerProfile,
  type DesignerDiagnostic,
  type DesignerRegistration,
  type WorkflowDefinition,
  type WorkflowDesign,
  type WorkflowNavigationIdentity,
  type WorkflowNavigationSelection,
  type WorkflowRendererScene,
  type WorkflowStep,
} from '@beehexa/workflow-designer-core';
import { describe, expect, test, vi } from 'vitest';
import * as playground from '../index.js';

type SampleStep = WorkflowStep & Readonly<{
  id: string;
  name: string;
  rootStep?: boolean;
  provider?: string;
  subWorkflowId?: string;
}>;

type NodeAddress = Readonly<{
  workflowPath: readonly string[];
  nodeId: string;
}>;

type SampleWorkflowEdit =
  | Readonly<{ kind: 'addNode'; workflowPath: readonly string[]; step: SampleStep; index?: number }>
  | Readonly<{ kind: 'changeNode'; workflowPath: readonly string[]; nodeId: string; step: SampleStep }>
  | Readonly<{ kind: 'moveNode'; workflowPath: readonly string[]; nodeId: string; position: Readonly<{ x: number; y: number }> }>
  | Readonly<{ kind: 'resizeNode'; workflowPath: readonly string[]; nodeId: string; size: Readonly<{ width: number; height: number }> }>
  | Readonly<{ kind: 'removeNode'; workflowPath: readonly string[]; nodeId: string }>
  | Readonly<{ kind: 'addConnection'; workflowPath: readonly string[]; sourceNodeId: string; targetNodeId: string; semanticLabel: string }>
  | Readonly<{
      kind: 'changeConnection';
      workflowPath: readonly string[];
      sourceNodeId: string;
      semanticLabel: string;
      nextTargetNodeId: string;
      nextSemanticLabel: string;
    }>
  | Readonly<{ kind: 'removeConnection'; workflowPath: readonly string[]; sourceNodeId: string; semanticLabel: string }>;

type CompositionControl = Readonly<{
  id: string;
  kind: 'add-node' | 'edge-label-pill';
  workflowPath: readonly string[];
  semanticLabel?: string;
}>;

type CompositionBreadcrumb = Readonly<{
  workflowIdentity: string;
  workflowPath: readonly string[];
  label: string;
}>;

type CompositionDraft = Readonly<{
  workflow: WorkflowDefinition<SampleStep>;
  design: WorkflowDesign;
}>;

type ResolvedSnapshot = Readonly<{
  state: Readonly<{
    profile: CompiledDesignerProfile;
    workflow: WorkflowDefinition<SampleStep>;
    design: WorkflowDesign;
    selection: WorkflowNavigationSelection;
    viewportTarget: WorkflowDesign['viewport'] | null;
    diagnostics: readonly DesignerDiagnostic[];
  }>;
  scene: WorkflowRendererScene<SampleStep>;
}>;

type CompositionView = Readonly<{
  revision: number;
  draft: CompositionDraft;
  snapshot: ResolvedSnapshot;
  activeWorkflowPath: readonly string[];
  breadcrumbs: readonly CompositionBreadcrumb[];
  selection: WorkflowNavigationSelection;
  interactionControls: readonly CompositionControl[];
  diagnostics: readonly DesignerDiagnostic[];
}>;

type CompositionTransition =
  | Readonly<{ ok: true; view: CompositionView }>
  | Readonly<{ ok: false; view: CompositionView | null; diagnostics: readonly DesignerDiagnostic[] }>;

type CompositionSession = Readonly<{
  open: () => Promise<CompositionTransition>;
  getView: () => CompositionView | null;
  apply: (edit: SampleWorkflowEdit) => Promise<CompositionTransition>;
  setSelection: (selection: WorkflowNavigationSelection) => CompositionView;
  enterSubworkflow: (owner: NodeAddress) => CompositionView;
  leaveSubworkflow: () => CompositionView;
  exportWorkflow: () => WorkflowDefinition<SampleStep>;
}>;

type CreateCompositionSession = (options: Readonly<{
  profile: CompiledDesignerProfile;
  workflow: WorkflowDefinition<SampleStep>;
  design: WorkflowDesign;
  registrations: readonly DesignerRegistration[];
}>) => CompositionSession;

const requireCreateCompositionSession = (): CreateCompositionSession => {
  const candidate = (playground as Readonly<Record<string, unknown>>)
    .createSampleWorkflowCompositionSession;
  expect(candidate, 'Story 2.3 public sample-workflow composition session factory')
    .toBeTypeOf('function');
  return candidate as CreateCompositionSession;
};

const shape = () => ({
  geometry: 'rectangle' as const,
  sizing: { mode: 'fixed' as const, width: 220, height: 80 },
});

const profile = (): CompiledDesignerProfile => compileDesignerProfile({
  schemaVersion: 1,
  metadata: { id: 'story-2-3', name: 'Sample workflow composition' },
  activeThemeId: 'light',
  themes: {},
  tokens: {},
  shapes: { default: shape(), unknown: shape() },
  nodeRules: [],
  connectivityRules: [],
  canvas: {},
  sampleWorkflows: [],
});

const registrations: readonly DesignerRegistration[] = Object.freeze([Object.freeze({
  hostId: 'story-2-3',
  routeId: 'sample-order',
  protocolVersion: 1,
  adapter: Object.freeze({
    id: 'story-2-3-adapter',
    protocolVersion: 1,
    capabilities: Object.freeze([]),
  }),
})]);

const sampleWorkflow = (): WorkflowDefinition<SampleStep> => ({
  id: 'sample-order',
  name: 'Sample order',
  routingFamily: 'hexasync-workflows',
  steps: [
    { id: 'start', name: 'Start', rootStep: true, provider: 'start', next: 'review' },
    { id: 'review', name: 'Review', provider: 'subprocess', subWorkflowId: 'review-flow', next: 'shipping' },
    { id: 'shipping', name: 'Shipping', provider: 'subprocess', subWorkflowId: 'shipping-flow', next: 'done' },
    { id: 'done', name: 'Done', provider: 'task' },
  ],
  subWorkflows: [
    {
      id: 'review-flow',
      name: 'Review flow',
      steps: [
        { id: 'child-start', name: 'Child start', rootStep: true, provider: 'start', next: 'shared' },
        { id: 'shared', name: 'Shared review step', provider: 'task' },
      ],
    },
    {
      id: 'shipping-flow',
      name: 'Shipping flow',
      steps: [
        { id: 'child-start', name: 'Child start', rootStep: true, provider: 'start', next: 'shared' },
        { id: 'shared', name: 'Shared shipping step', provider: 'task' },
      ],
    },
  ],
});

const design = (): WorkflowDesign => ({
  schemaVersion: 1,
  workflowPath: ['sample-order'],
  nodes: {},
  edges: {},
});

const selectedNode = (workflowPath: readonly string[], id: string): WorkflowNavigationIdentity => ({
  kind: 'node',
  workflowPath,
  id,
});

const selection = (identity?: WorkflowNavigationIdentity): WorkflowNavigationSelection => ({
  nodes: identity === undefined ? [] : [identity],
  routes: [],
  ...(identity === undefined ? {} : { focus: identity }),
});

const requireSuccess = (transition: CompositionTransition): CompositionView => {
  expect(transition.ok, transition.ok ? undefined : JSON.stringify(transition.diagnostics)).toBe(true);
  if (!transition.ok) throw new Error('Expected successful composition transition.');
  return transition.view;
};

const assertCanonicalProjection = async (view: CompositionView): Promise<void> => {
  const result = await compile({
    profile: view.snapshot.state.profile,
    workflow: view.draft.workflow,
    design: view.draft.design,
    registrations,
  });
  expect(result.ok, JSON.stringify(result.diagnostics)).toBe(true);
  if (!result.ok) throw new Error('Expected canonical core compilation to succeed.');
  expect(view.snapshot.scene.nodes).toEqual(result.scene.nodes);
  expect(view.snapshot.scene.routes).toEqual(result.scene.routes);
  expect(view.snapshot.scene.diagnosticMarkers).toEqual(result.scene.diagnosticMarkers);
  expect(view.diagnostics).toEqual(result.diagnostics);
  expect(view.snapshot.state.diagnostics).toBe(view.snapshot.scene.diagnostics);
};

const findStep = (
  workflow: WorkflowDefinition<SampleStep>,
  workflowPath: readonly string[],
  nodeId: string,
): SampleStep | undefined => {
  const localPath = workflowPath.slice(1);
  let scope: WorkflowDefinition<SampleStep> | undefined = workflow;
  for (const identity of localPath) {
    scope = scope?.subWorkflows?.find(candidate =>
      (candidate.id ?? candidate.key ?? candidate.name) === identity);
  }
  return scope?.steps.find(step => step.id === nodeId);
};

describe('Story 2.3 — compose workflows and nested subworkflows', () => {
  test('[P0] edits sample nodes and connections through canonical compilation without production execution, then exports semantics without controls (AC-1, AC-3)', async () => {
    // Given an in-memory sample workflow and an execution trap that the playground must never invoke
    const createCompositionSession = requireCreateCompositionSession();
    const productionExecution = vi.fn(() => {
      throw new Error('Production workflow execution must remain unreachable.');
    });
    const sourceWorkflow = sampleWorkflow();
    const sourceBytes = JSON.stringify(sourceWorkflow);
    const session = createCompositionSession({
      profile: profile(),
      workflow: sourceWorkflow,
      design: design(),
      registrations,
      productionExecution,
    } as unknown as Parameters<CreateCompositionSession>[0]);
    const firstOpen = session.open();
    expect(session.open()).toBe(firstOpen);
    let view = requireSuccess(await firstOpen);
    await assertCanonicalProjection(view);

    const initialSnapshot = view.snapshot;
    const authoredNextConflict = await session.apply({
      kind: 'addConnection',
      workflowPath: ['sample-order'],
      sourceNodeId: 'start',
      targetNodeId: 'done',
      semanticLabel: 'invalid-overwrite',
    });
    expect(authoredNextConflict.ok).toBe(false);
    if (authoredNextConflict.ok) throw new Error('Expected an authored next shape to be retained.');
    expect(authoredNextConflict.view?.snapshot).toBe(initialSnapshot);
    expect(authoredNextConflict.view?.revision).toBe(0);

    // When semantic and presentation edits cover add/change/move/resize/connect/disconnect/remove
    const edits: readonly SampleWorkflowEdit[] = [
      { kind: 'addNode', workflowPath: ['sample-order'], step: { id: 'archive', name: 'Archive', provider: 'task' } },
      { kind: 'changeNode', workflowPath: ['sample-order'], nodeId: 'archive', step: { id: 'archive', name: 'Archive order', provider: 'task' } },
      { kind: 'moveNode', workflowPath: ['sample-order'], nodeId: 'archive', position: { x: 480, y: 96 } },
      { kind: 'resizeNode', workflowPath: ['sample-order'], nodeId: 'archive', size: { width: 260, height: 120 } },
      { kind: 'addConnection', workflowPath: ['sample-order'], sourceNodeId: 'done', targetNodeId: 'archive', semanticLabel: 'archived' },
      {
        kind: 'changeConnection',
        workflowPath: ['sample-order'],
        sourceNodeId: 'done',
        semanticLabel: 'archived',
        nextTargetNodeId: 'archive',
        nextSemanticLabel: 'completed',
      },
    ];
    let expectedRevision = 0;
    for (const edit of edits) {
      const priorSnapshot = view.snapshot;
      view = requireSuccess(await session.apply(edit));
      expectedRevision += 1;
      expect(view.revision).toBe(expectedRevision);
      expect(view.snapshot).not.toBe(priorSnapshot);
      await assertCanonicalProjection(view);
    }

    // Then the committed draft carries exact scoped design and semantic route data
    expect(findStep(view.draft.workflow, ['sample-order'], 'archive')).toMatchObject({
      id: 'archive',
      name: 'Archive order',
    });
    expect(Object.values(view.draft.design.nodes)).toContainEqual(expect.objectContaining({
      workflowPath: ['sample-order'],
      nodeId: 'archive',
      position: { x: 480, y: 96 },
      size: { width: 260, height: 120 },
    }));
    expect(findStep(view.draft.workflow, ['sample-order'], 'done')?.next).toEqual({
      routeKey: '$playground.sample-route',
      routes: { completed: 'archive' },
    });
    expect(view.interactionControls).toEqual(expect.arrayContaining([
      expect.objectContaining({ kind: 'add-node', workflowPath: ['sample-order'] }),
      expect.objectContaining({ kind: 'edge-label-pill', semanticLabel: 'completed' }),
    ]));

    // And export contains only semantic workflow data, never interaction controls
    const exported = session.exportWorkflow();
    expect(exported).not.toBe(view.draft.workflow);
    expect(Object.isFrozen(exported)).toBe(true);
    expect(findStep(exported, ['sample-order'], 'done')?.next).toEqual({
      routeKey: '$playground.sample-route',
      routes: { completed: 'archive' },
    });
    expect(JSON.stringify(exported)).not.toMatch(/add-node|edge-label-pill/);

    // And removing the semantic connection before the node remains a valid canonical transaction
    view = requireSuccess(await session.apply({
      kind: 'removeConnection',
      workflowPath: ['sample-order'],
      sourceNodeId: 'done',
      semanticLabel: 'completed',
    }));
    await assertCanonicalProjection(view);
    view = requireSuccess(await session.apply({
      kind: 'removeNode',
      workflowPath: ['sample-order'],
      nodeId: 'archive',
    }));
    await assertCanonicalProjection(view);
    expect(findStep(view.draft.workflow, ['sample-order'], 'archive')).toBeUndefined();
    expect(Object.values(view.draft.design.nodes).some(node =>
      node.workflowPath.join('/') === 'sample-order' && node.nodeId === 'archive')).toBe(false);
    expect(productionExecution).not.toHaveBeenCalled();
    expect(JSON.stringify(sourceWorkflow)).toBe(sourceBytes);
  });

  test('[P0] scopes nested breadcrumbs, selection, and design by workflow identity while retaining a safe canvas with source diagnostics (AC-2, AC-4)', async () => {
    // Given two child workflows that intentionally reuse local node identities
    const createCompositionSession = requireCreateCompositionSession();
    const session = createCompositionSession({
      profile: profile(),
      workflow: sampleWorkflow(),
      design: design(),
      registrations,
    });
    let view = requireSuccess(await session.open());
    view = session.setSelection(selection(selectedNode(['sample-order'], 'review')));
    expect(view.selection).toBe(view.snapshot.state.selection);
    expect(view.selection).toBe(view.snapshot.scene.selection);

    // When entering the review child, editing its duplicate local node, leaving, and entering shipping
    view = session.enterSubworkflow({ workflowPath: ['sample-order'], nodeId: 'review' });
    expect(view.activeWorkflowPath).toEqual(['sample-order', 'review-flow']);
    expect(view.breadcrumbs).toEqual([
      { workflowIdentity: 'sample-order', workflowPath: ['sample-order'], label: 'Sample order' },
      {
        workflowIdentity: 'review-flow',
        workflowPath: ['sample-order', 'review-flow'],
        label: 'Review flow',
      },
    ]);
    expect(view.selection).toEqual(selection());
    view = session.setSelection(selection(selectedNode(['sample-order', 'review-flow'], 'shared')));
    view = requireSuccess(await session.apply({
      kind: 'moveNode',
      workflowPath: ['sample-order', 'review-flow'],
      nodeId: 'shared',
      position: { x: 420, y: 96 },
    }));
    view = session.leaveSubworkflow();
    expect(view.selection).toEqual(selection(selectedNode(['sample-order'], 'review')));
    view = session.enterSubworkflow({ workflowPath: ['sample-order'], nodeId: 'shipping' });
    expect(view.activeWorkflowPath).toEqual(['sample-order', 'shipping-flow']);
    expect(view.selection).toEqual(selection());
    view = requireSuccess(await session.apply({
      kind: 'moveNode',
      workflowPath: ['sample-order', 'shipping-flow'],
      nodeId: 'shared',
      position: { x: 860, y: 144 },
    }));

    // Then identical local node IDs remain isolated by their resolved workflow paths
    const sharedDesign = Object.values(view.draft.design.nodes)
      .filter(node => node.nodeId === 'shared')
      .map(node => ({ workflowPath: node.workflowPath, position: node.position }));
    expect(sharedDesign).toEqual(expect.arrayContaining([
      { workflowPath: ['sample-order', 'review-flow'], position: { x: 420, y: 96 } },
      { workflowPath: ['sample-order', 'shipping-flow'], position: { x: 860, y: 144 } },
    ]));
    view = session.leaveSubworkflow();
    view = session.enterSubworkflow({ workflowPath: ['sample-order'], nodeId: 'review' });
    expect(view.selection).toEqual(selection(selectedNode(['sample-order', 'review-flow'], 'shared')));
    view = session.leaveSubworkflow();

    // When a second owner is changed to claim the same child workflow
    const lastValidSnapshot = view.snapshot;
    const lastValidDraft = view.draft;
    const ambiguous = await session.apply({
      kind: 'changeNode',
      workflowPath: ['sample-order'],
      nodeId: 'shipping',
      step: {
        id: 'shipping',
        name: 'Shipping',
        provider: 'subprocess',
        subWorkflowId: 'review-flow',
        next: 'done',
      },
    });

    // Then the rejected candidate cannot replace the last valid canvas or committed draft
    expect(ambiguous.ok).toBe(false);
    if (ambiguous.ok) throw new Error('Expected ambiguous nesting to be rejected.');
    expect(ambiguous.view).not.toBeNull();
    if (ambiguous.view === null) throw new Error('Expected the last valid composition view.');
    expect(ambiguous.view.snapshot).toBe(lastValidSnapshot);
    expect(ambiguous.view.draft).toBe(lastValidDraft);
    expect(ambiguous.view.revision).toBe(view.revision);
    expect(ambiguous.diagnostics).toContainEqual(expect.objectContaining({
      code: 'DESIGNER_PLAYGROUND_NESTED_OWNER_AMBIGUOUS',
      phase: 'workflow',
      workflowPath: ['sample-order'],
      sourceStepIdentity: 'shipping',
      sourcePath: ['subWorkflowId'],
      targetIdentity: 'review-flow',
    }));

    // When a semantically valid connection names a missing target
    const missing = await session.apply({
      kind: 'addConnection',
      workflowPath: ['sample-order'],
      sourceNodeId: 'done',
      targetNodeId: 'absent-target',
      semanticLabel: 'missing',
    });

    // Then canonical core publishes its safest partial scene and actionable source location
    view = requireSuccess(missing);
    expect(view.snapshot.scene.nodes.length).toBeGreaterThan(0);
    expect(view.snapshot.scene.routes.some(route => route.target.id === 'absent-target')).toBe(false);
    expect(view.snapshot.scene.diagnosticMarkers).toContainEqual(expect.objectContaining({
      kind: 'missing-target',
      workflowPath: ['sample-order'],
      sourceNodeId: 'done',
      targetIdentity: 'absent-target',
    }));
    expect(view.diagnostics).toContainEqual(expect.objectContaining({
      code: 'ROUTE_TARGET_MISSING',
      workflowPath: ['sample-order'],
      sourceStepIdentity: 'done',
      sourcePath: ['next', 'routes', 'missing'],
      targetIdentity: 'absent-target',
    }));
    expect(view.snapshot.state.diagnostics).toBe(view.snapshot.scene.diagnostics);
    expect(view.diagnostics).toBe(view.snapshot.scene.diagnostics);
  });

  test('[P0] serializes scoped edits and contains canonical failures without cascading connections or losing newer selection', async () => {
    const createCompositionSession = requireCreateCompositionSession();
    const session = createCompositionSession({
      profile: profile(),
      workflow: sampleWorkflow(),
      design: design(),
      registrations,
    });
    requireSuccess(await session.open());

    const first = session.apply({
      kind: 'addNode',
      workflowPath: ['sample-order'],
      step: { id: 'queued-a', name: 'Queued A', provider: 'task' },
    });
    const second = session.apply({
      kind: 'addNode',
      workflowPath: ['sample-order'],
      step: { id: 'queued-b', name: 'Queued B', provider: 'task' },
    });
    session.enterSubworkflow({ workflowPath: ['sample-order'], nodeId: 'review' });

    const firstView = requireSuccess(await first);
    const secondView = requireSuccess(await second);
    expect(firstView.revision).toBe(1);
    expect(secondView.revision).toBe(2);
    expect(secondView.activeWorkflowPath).toEqual(['sample-order', 'review-flow']);
    expect(findStep(secondView.draft.workflow, ['sample-order'], 'queued-a')).toBeDefined();
    expect(findStep(secondView.draft.workflow, ['sample-order'], 'queued-b')).toBeDefined();

    const beforeWrongPath = secondView;
    const wrongPath = await session.apply({
      kind: 'addNode',
      workflowPath: ['sample-order'],
      step: { id: 'wrong-scope', name: 'Wrong scope', provider: 'task' },
    });
    expect(wrongPath.ok).toBe(false);
    if (wrongPath.ok) throw new Error('Expected the non-active workflow path to be rejected.');
    expect(wrongPath.view?.snapshot).toBe(beforeWrongPath.snapshot);
    expect(wrongPath.view?.draft).toBe(beforeWrongPath.draft);

    const beforeCanonicalFailure = session.getView();
    if (beforeCanonicalFailure === null) throw new Error('Expected an open composition view.');
    const noScene = await session.apply({
      kind: 'changeNode',
      workflowPath: ['sample-order', 'review-flow'],
      nodeId: 'shared',
      step: {
        id: 'shared',
        name: 'Second child entry',
        provider: 'task',
        rootStep: true,
      },
    });
    expect(noScene.ok).toBe(false);
    if (noScene.ok) throw new Error('Expected canonical entry validation to reject the candidate.');
    expect(noScene.diagnostics).toContainEqual(expect.objectContaining({
      code: 'WORKFLOW_ENTRY_CARDINALITY',
      workflowPath: ['sample-order', 'review-flow'],
    }));
    expect(noScene.view?.snapshot).toBe(beforeCanonicalFailure.snapshot);
    expect(noScene.view?.draft).toBe(beforeCanonicalFailure.draft);

    session.leaveSubworkflow();
    requireSuccess(await session.apply({
      kind: 'addNode',
      workflowPath: ['sample-order'],
      step: { id: 'removable-target', name: 'Removable target', provider: 'task' },
    }));
    let rootView = requireSuccess(await session.apply({
      kind: 'addConnection',
      workflowPath: ['sample-order'],
      sourceNodeId: 'done',
      targetNodeId: 'removable-target',
      semanticLabel: 'still-authored',
    }));
    const outgoingRemoval = await session.apply({
      kind: 'removeNode',
      workflowPath: ['sample-order'],
      nodeId: 'done',
    });
    expect(outgoingRemoval.ok).toBe(false);
    if (outgoingRemoval.ok) throw new Error('Expected outgoing connections to block source removal.');
    expect(outgoingRemoval.view?.snapshot).toBe(rootView.snapshot);
    expect(findStep(outgoingRemoval.view!.draft.workflow, ['sample-order'], 'done')?.next).toEqual({
      routeKey: '$playground.sample-route',
      routes: { 'still-authored': 'removable-target' },
    });

    session.setSelection(selection(selectedNode(['sample-order'], 'removable-target')));
    const targetRemoval = session.apply({
      kind: 'removeNode',
      workflowPath: ['sample-order'],
      nodeId: 'removable-target',
    });
    session.setSelection(selection(selectedNode(['sample-order'], 'done')));
    rootView = requireSuccess(await targetRemoval);
    expect(rootView.selection).toEqual(selection(selectedNode(['sample-order'], 'done')));
    expect(rootView.selection).toBe(rootView.snapshot.state.selection);
    expect(findStep(rootView.draft.workflow, ['sample-order'], 'removable-target')).toBeUndefined();
    expect(findStep(rootView.draft.workflow, ['sample-order'], 'done')?.next).toEqual({
      routeKey: '$playground.sample-route',
      routes: { 'still-authored': 'removable-target' },
    });
    expect(rootView.diagnostics).toContainEqual(expect.objectContaining({
      code: 'ROUTE_TARGET_MISSING',
      sourceStepIdentity: 'done',
      targetIdentity: 'removable-target',
    }));

    const keyedWorkflow = {
      ...sampleWorkflow(),
      id: '   ',
      key: 'sample-order-key',
    };
    const keyedSession = createCompositionSession({
      profile: profile(),
      workflow: keyedWorkflow,
      design: { ...design(), workflowPath: ['sample-order-key'] },
      registrations,
    });
    expect(requireSuccess(await keyedSession.open()).activeWorkflowPath)
      .toEqual(['sample-order-key']);
  });
});
