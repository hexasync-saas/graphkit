import {
  DESIGNER_DIAGNOSTIC_SCHEMA_VERSION,
  DesignerProfileValidationError,
  DesignerThemeInheritanceError,
  compile,
  compileDesignerProfile,
  type CompiledDesignerProfile,
  type DesignerDiagnostic,
  type DesignerProfileJsonValue,
  type DesignerProfile,
  type DesignerRegistration,
  type WorkflowDefinition,
  type WorkflowDesign,
  type WorkflowRendererNode,
  type WorkflowRendererRoute,
  type WorkflowRendererScene,
  type WorkflowStep,
} from '@beehexa/workflow-designer-core';
import type {
  PlaygroundCanonicalState,
  PlaygroundResolvedSnapshot,
} from './playgroundSession.js';
import { cloneOwned } from './ownedData.js';
import { registerProfileStudioWorkspaceControls } from './workspaceSessionCoordination.js';

export type WorkflowRendererTheme = WorkflowRendererScene['theme'];

export type PlaygroundProfileStudioFocus =
  | Readonly<{ readonly kind: 'theme' }>
  | Readonly<{
      readonly kind: 'shape' | 'node-rule' | 'content';
      readonly workflowPath: readonly string[];
      readonly nodeId: string;
    }>
  | Readonly<{
      readonly kind: 'connectivity';
      readonly workflowPath: readonly string[];
      readonly routeId: string;
    }>;

export type PlaygroundProfileStudioPreview =
  | Readonly<{ readonly kind: 'theme'; readonly value: WorkflowRendererTheme }>
  | Readonly<{
      readonly kind: 'shape' | 'node-rule' | 'content';
      readonly value: WorkflowRendererNode;
    }>
  | Readonly<{ readonly kind: 'connectivity'; readonly value: WorkflowRendererRoute }>;

export type PlaygroundProfileStudioTrace =
  | Readonly<{
      readonly kind: 'node-rule';
      readonly value: Readonly<Record<string, unknown>>;
    }>
  | Readonly<{
      readonly kind: 'connectivity';
      readonly value: WorkflowRendererRoute['connectionTrace'];
    }>
  | Readonly<{
      readonly kind: 'content';
      readonly value: WorkflowRendererNode['content']['trace'];
    }>
  | null;

export interface PlaygroundProfileStudioView<
  TStep extends WorkflowStep = WorkflowStep,
> {
  readonly revision: number;
  readonly activeProfile: CompiledDesignerProfile;
  readonly snapshot: PlaygroundResolvedSnapshot<TStep>;
  readonly focus: PlaygroundProfileStudioFocus;
  readonly preview: PlaygroundProfileStudioPreview;
  readonly trace: PlaygroundProfileStudioTrace;
  readonly diagnostics: readonly DesignerDiagnostic[];
}

export type PlaygroundProfileStudioTransitionResult<
  TStep extends WorkflowStep = WorkflowStep,
> =
  | Readonly<{ readonly ok: true; readonly view: PlaygroundProfileStudioView<TStep> }>
  | Readonly<{
      readonly ok: false;
      readonly view: PlaygroundProfileStudioView<TStep> | null;
      readonly diagnostics: readonly DesignerDiagnostic[];
    }>;

export interface CreatePlaygroundProfileStudioSessionOptions<
  TStep extends WorkflowStep = WorkflowStep,
> {
  readonly profile: unknown;
  readonly workflow: WorkflowDefinition<TStep>;
  readonly design: WorkflowDesign;
  readonly registrations: readonly DesignerRegistration[];
  readonly initialFocus: PlaygroundProfileStudioFocus;
}

export interface PlaygroundProfileStudioSession<
  TStep extends WorkflowStep = WorkflowStep,
> {
  readonly open: () => Promise<PlaygroundProfileStudioTransitionResult<TStep>>;
  readonly getView: () => PlaygroundProfileStudioView<TStep> | null;
  readonly setFocus: (
    focus: PlaygroundProfileStudioFocus,
  ) => PlaygroundProfileStudioView<TStep>;
  readonly applyProfile: (
    candidateProfile: unknown,
    focus: PlaygroundProfileStudioFocus,
  ) => Promise<PlaygroundProfileStudioTransitionResult<TStep>>;
}

const pathsEqual = (left: readonly string[], right: readonly string[]): boolean =>
  left.length === right.length && left.every((segment, index) => segment === right[index]);

const freezeFocus = (focus: PlaygroundProfileStudioFocus): PlaygroundProfileStudioFocus => {
  if (focus.kind === 'theme') return Object.freeze({ kind: 'theme' });
  const workflowPath = Object.freeze([...focus.workflowPath]);
  return focus.kind === 'connectivity'
    ? Object.freeze({ kind: 'connectivity', workflowPath, routeId: focus.routeId })
    : Object.freeze({ kind: focus.kind, workflowPath, nodeId: focus.nodeId });
};

const diagnostic = (
  code: string,
  safeMessage: string,
  workflowPath: readonly string[],
  sourcePath: readonly string[],
  safeDetails: Readonly<Record<string, DesignerProfileJsonValue>> = Object.freeze({}),
): DesignerDiagnostic => Object.freeze({
  schemaVersion: DESIGNER_DIAGNOSTIC_SCHEMA_VERSION,
  id: `designer:profile-studio:${JSON.stringify([code, workflowPath, sourcePath, safeDetails])}`,
  code,
  severity: 'error',
  phase: 'profile',
  workflowPath: Object.freeze([...workflowPath]),
  sourcePath: Object.freeze([...sourcePath]),
  safeMessage,
  safeDetails,
});

const validationDiagnostic = (error: unknown): DesignerDiagnostic => {
  if (error instanceof DesignerProfileValidationError) {
    const safeDetails: Record<string, DesignerProfileJsonValue> = {};
    if (error instanceof DesignerThemeInheritanceError) {
      safeDetails.involvedThemeIds = Object.freeze([...error.involvedThemeIds]);
      safeDetails.inheritancePath = Object.freeze([...error.inheritancePath]);
    }
    return diagnostic(
      error.code,
      error.message,
      Object.freeze([]),
      Object.freeze([error.path]),
      Object.freeze(safeDetails),
    );
  }
  return diagnostic(
    'DESIGNER_PROFILE_INVALID_INPUT',
    'The candidate designer profile is invalid.',
    Object.freeze([]),
    Object.freeze(['$']),
  );
};

const focusDiagnostic = (focus: PlaygroundProfileStudioFocus): DesignerDiagnostic => {
  const workflowPath = focus.kind === 'theme' ? Object.freeze([]) : focus.workflowPath;
  const address = focus.kind === 'connectivity'
    ? focus.routeId
    : focus.kind === 'theme' ? 'theme' : focus.nodeId;
  return diagnostic(
    'DESIGNER_PLAYGROUND_PROFILE_FOCUS_NOT_FOUND',
    'The requested profile studio focus does not exist in the canonical scene.',
    workflowPath,
    Object.freeze([address]),
    Object.freeze({ kind: focus.kind, address }),
  );
};


type Projection = Readonly<{
  readonly focus: PlaygroundProfileStudioFocus;
  readonly preview: PlaygroundProfileStudioPreview;
  readonly trace: PlaygroundProfileStudioTrace;
}>;

const projectFocus = <TStep extends WorkflowStep>(
  scene: WorkflowRendererScene<TStep>,
  requestedFocus: PlaygroundProfileStudioFocus,
): Projection | null => {
  const focus = freezeFocus(requestedFocus);
  if (focus.kind === 'theme') {
    return Object.freeze({
      focus,
      preview: Object.freeze({ kind: 'theme', value: scene.theme }),
      trace: null,
    });
  }

  if (focus.kind === 'connectivity') {
    const route = scene.routes.find(candidate =>
      candidate.id === focus.routeId && pathsEqual(candidate.workflowPath, focus.workflowPath));
    if (route === undefined) return null;
    return Object.freeze({
      focus,
      preview: Object.freeze({ kind: 'connectivity', value: route }),
      trace: Object.freeze({ kind: 'connectivity', value: route.connectionTrace }),
    });
  }

  const node = scene.nodes.find(candidate =>
    candidate.id === focus.nodeId && pathsEqual(candidate.workflowPath, focus.workflowPath));
  if (node === undefined) return null;
  let trace: PlaygroundProfileStudioTrace = null;
  if (focus.kind === 'content') {
    trace = Object.freeze({ kind: 'content', value: node.content.trace });
  } else if (focus.kind === 'node-rule') {
    const provenance = scene.diagnostics.find(candidate =>
      candidate.code === 'DESIGNER_NODE_RULE_MULTI_MATCH'
      && candidate.sourceStepIdentity === focus.nodeId
      && pathsEqual(candidate.workflowPath, focus.workflowPath))?.safeDetails;
    if (provenance !== undefined) {
      trace = Object.freeze({ kind: 'node-rule', value: provenance });
    }
  }
  return Object.freeze({
    focus,
    preview: Object.freeze({ kind: focus.kind, value: node }),
    trace,
  });
};

const snapshotFrom = <TStep extends WorkflowStep>(
  profile: CompiledDesignerProfile,
  workflow: WorkflowDefinition<TStep>,
  design: WorkflowDesign,
  scene: WorkflowRendererScene<TStep>,
  selection: WorkflowRendererScene<TStep>['selection'],
): PlaygroundResolvedSnapshot<TStep> => {
  const selectedScene = scene.selection === selection
    ? scene
    : Object.freeze({ ...scene, selection });
  const state: PlaygroundCanonicalState<TStep> = Object.freeze({
    profile,
    workflow,
    design,
    selection,
    viewportTarget: design.viewport ?? null,
    diagnostics: selectedScene.diagnostics,
  });
  return Object.freeze({ state, scene: selectedScene });
};

type PreparedProfileCandidate<TStep extends WorkflowStep> =
  | Readonly<{
      readonly ok: true;
      readonly profile: CompiledDesignerProfile;
      readonly portableSource: DesignerProfile;
      readonly focus: PlaygroundProfileStudioFocus;
      readonly workspace: PlaygroundResolvedSnapshot<TStep> | null;
    }>
  | Readonly<{
      readonly ok: false;
      readonly diagnostics: readonly DesignerDiagnostic[];
    }>;

export const createPlaygroundProfileStudioSession = <
  TStep extends WorkflowStep = WorkflowStep,
>(
  options: CreatePlaygroundProfileStudioSessionOptions<TStep>,
): PlaygroundProfileStudioSession<TStep> => {
  const workflow = cloneOwned(options.workflow);
  const design = cloneOwned(options.design);
  const registrations = cloneOwned(options.registrations);
  let workspaceSnapshotProvider: () => PlaygroundResolvedSnapshot<TStep> | null = () => null;
  const listeners = new Set<(snapshot: PlaygroundResolvedSnapshot<TStep>) => void>();
  let revision = 0;
  let view: PlaygroundProfileStudioView<TStep> | null = null;
  let transitionQueue: Promise<void> = Promise.resolve();
  const portableProfileSources = new WeakMap<object, DesignerProfile>();
  let openPromise: Promise<PlaygroundProfileStudioTransitionResult<TStep>> | null = null;

  let profileWriter: PlaygroundProfileStudioSession<TStep>['applyProfile'] | null = null;
  const prepare = (
    candidateProfile: unknown,
    requestedFocus: PlaygroundProfileStudioFocus,
    workspace: PlaygroundResolvedSnapshot<TStep> | null,
  ): PreparedProfileCandidate<TStep> => {
    let focus: PlaygroundProfileStudioFocus;
    try {
      focus = freezeFocus(requestedFocus);
    } catch {
      return Object.freeze({
        ok: false,
        diagnostics: Object.freeze([diagnostic(
          'DESIGNER_PLAYGROUND_PROFILE_FOCUS_INVALID',
          'The requested profile studio focus is invalid.',
          Object.freeze([]),
          Object.freeze(['focus']),
        )]),
      });
    }
    try {
      const portableSource = cloneOwned(candidateProfile) as DesignerProfile;
      return Object.freeze({
        ok: true,
        profile: compileDesignerProfile(portableSource),
        portableSource,
        focus,
        workspace,
      });
    } catch (error) {
      return Object.freeze({
        ok: false,
        diagnostics: Object.freeze([validationDiagnostic(error)]),
      });
    }
  };

  const initialCandidate = prepare(options.profile, options.initialFocus, null);

  const failure = (
    diagnostics: readonly DesignerDiagnostic[],
  ): PlaygroundProfileStudioTransitionResult<TStep> => Object.freeze({
    ok: false,
    view,
    diagnostics,
  });

  const compileCandidate = async (
    candidate: Extract<PreparedProfileCandidate<TStep>, Readonly<{ readonly ok: true }>>,
    nextRevision: number,
    publish = true,
  ): Promise<PlaygroundProfileStudioTransitionResult<TStep>> => {
    const candidateWorkflow = candidate.workspace?.state.workflow ?? workflow;
    const candidateDesign = candidate.workspace?.state.design ?? design;
    const candidateSelection = candidate.workspace?.state.selection
      ?? view?.snapshot.state.selection
      ?? Object.freeze({ nodes: Object.freeze([]), routes: Object.freeze([]) });
    let result;
    try {
      result = await compile({
        profile: candidate.profile,
        workflow: candidateWorkflow,
        design: candidateDesign,
        registrations,
      });
    } catch {
      return failure(Object.freeze([diagnostic(
        'DESIGNER_PLAYGROUND_PROFILE_COMPILE_FAILED',
        'The candidate designer profile could not be compiled.',
        Object.freeze([]),
        Object.freeze(['$']),
      )]));
    }
    if (!result.ok) return failure(result.diagnostics);

    const latestSelection = workspaceSnapshotProvider()?.state.selection ?? candidateSelection;
    const snapshot = snapshotFrom(
      candidate.profile,
      candidateWorkflow,
      candidateDesign,
      result.scene,
      latestSelection,
    );
    portableProfileSources.set(snapshot, candidate.portableSource);
    const projection = projectFocus(snapshot.scene, candidate.focus);
    if (projection === null) return failure(Object.freeze([focusDiagnostic(candidate.focus)]));
    const candidateView: PlaygroundProfileStudioView<TStep> = Object.freeze({
      revision: nextRevision,
      activeProfile: candidate.profile,
      snapshot,
      focus: projection.focus,
      preview: projection.preview,
      trace: projection.trace,
      diagnostics: snapshot.scene.diagnostics,
    });
    if (publish) {
      revision = nextRevision;
      view = candidateView;
      for (const listener of listeners) listener(snapshot);
    }
    return Object.freeze({ ok: true, view: candidateView });
  };

  const enqueue = (
    operation: () => Promise<PlaygroundProfileStudioTransitionResult<TStep>>,
  ): Promise<PlaygroundProfileStudioTransitionResult<TStep>> => {
    const task = transitionQueue.then(operation);
    transitionQueue = task.then(() => undefined, () => undefined);
    return task;
  };

  const open = (): Promise<PlaygroundProfileStudioTransitionResult<TStep>> => {
    if (openPromise !== null) return openPromise;
    openPromise = enqueue(() => initialCandidate.ok
      ? compileCandidate(initialCandidate, 0)
      : Promise.resolve(failure(initialCandidate.diagnostics)));
    return openPromise;
  };

  const applyProfile = (
    candidateProfile: unknown,
    focus: PlaygroundProfileStudioFocus,
  ): Promise<PlaygroundProfileStudioTransitionResult<TStep>> => {
    if (profileWriter !== null) return profileWriter(candidateProfile, focus);
    const prepared = prepare(candidateProfile, focus, workspaceSnapshotProvider());
    return enqueue(() => {
      if (view === null) {
        return Promise.resolve(failure(Object.freeze([diagnostic(
          'DESIGNER_PLAYGROUND_PROFILE_STUDIO_NOT_OPEN',
          'Open the profile studio before applying a candidate profile.',
          Object.freeze([]),
          Object.freeze(['$']),
        )])));
      }
      return prepared.ok
        ? compileCandidate(prepared, revision + 1)
        : Promise.resolve(failure(prepared.diagnostics));
    });
  };

  const setFocus = (focus: PlaygroundProfileStudioFocus): PlaygroundProfileStudioView<TStep> => {
    if (view === null) throw new TypeError('The profile studio session is not open.');
    const latestWorkspace = workspaceSnapshotProvider();
    const sourceSnapshot = latestWorkspace?.state.profile === view.activeProfile
      ? latestWorkspace
      : view.snapshot;
    const projection = projectFocus(sourceSnapshot.scene, focus);
    if (projection === null) {
      throw new TypeError('The requested profile studio focus does not exist in the canonical scene.');
    }
    view = Object.freeze({
      ...view,
      snapshot: sourceSnapshot,
      focus: projection.focus,
      preview: projection.preview,
      trace: projection.trace,
      diagnostics: sourceSnapshot.scene.diagnostics,
    });
    return view;
  };
  const prepareSnapshotAdoption = (
    nextSnapshot: PlaygroundResolvedSnapshot<TStep>,
    focus?: PlaygroundProfileStudioFocus,
    acceptedSource?: DesignerProfile,
    nextRevision = revision,
  ): (() => void) => {
    if (view === null) {
      throw new TypeError('The profile studio session is not open.');
    }
    const projection = projectFocus(nextSnapshot.scene, focus ?? view.focus)
      ?? projectFocus(nextSnapshot.scene, Object.freeze({ kind: 'theme' }));
    if (projection === null) {
      throw new TypeError('The canonical snapshot does not expose a theme projection.');
    }
    const nextView: PlaygroundProfileStudioView<TStep> = Object.freeze({
      ...view,
      revision: nextRevision,
      activeProfile: nextSnapshot.state.profile,
      snapshot: nextSnapshot,
      focus: projection.focus,
      preview: projection.preview,
      trace: projection.trace,
      diagnostics: nextSnapshot.scene.diagnostics,
    });
    const portableSource = acceptedSource ?? portableProfileSources.get(nextSnapshot)
      ?? portableProfileSources.get(view.snapshot);
    if (portableSource !== undefined) {
      portableProfileSources.set(nextSnapshot, portableSource);
    }
    return () => {
      revision = nextRevision;
      view = nextView;
    };
  };

  const session: PlaygroundProfileStudioSession<TStep> = Object.freeze({
    open,
    getView: () => view,
    setFocus,
    applyProfile,
  });
  registerProfileStudioWorkspaceControls(session, Object.freeze({
    prepareProfile: async (candidate: unknown, focus: PlaygroundProfileStudioFocus) => {
      const prepared = prepare(candidate, focus, workspaceSnapshotProvider());
      return prepared.ok ? compileCandidate(prepared, revision + 1, false) : failure(prepared.diagnostics);
    },
    bindProfileWriter: (writer: PlaygroundProfileStudioSession<TStep>['applyProfile']): void => {
      if (profileWriter !== null) throw new TypeError('The profile studio already has a transaction owner.');
      profileWriter = writer;
    },
    notify: (): void => {
      if (view !== null) for (const listener of listeners) listener(view.snapshot);
    },
    setWorkspaceSnapshotProvider: (
      provider: () => PlaygroundResolvedSnapshot<TStep> | null,
    ): void => {
      workspaceSnapshotProvider = provider;
    },
    prepareSnapshotAdoption,
    getPortableProfileSource: (
      snapshot: PlaygroundResolvedSnapshot<TStep>,
    ): DesignerProfile | null => portableProfileSources.get(snapshot) ?? null,
    getRegistrations: () => registrations,
    subscribe: (
      listener: (snapshot: PlaygroundResolvedSnapshot<TStep>) => void,
    ): (() => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  }));
  return session;
};
