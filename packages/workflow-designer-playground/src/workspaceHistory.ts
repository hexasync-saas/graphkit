import {
  DESIGNER_DIAGNOSTIC_SCHEMA_VERSION,
  DesignerProfileValidationError,
  DesignerThemeInheritanceError,
  compile,
  compileDesignerProfile,
  type DesignerDiagnostic,
  type DesignerProfileJsonValue,
  type DesignerProfile,
  type WorkflowDefinition,
  type WorkflowDesign,
  type WorkflowNavigationIdentity,
  type WorkflowNavigationSelection,
  type WorkflowRendererNode,
  type WorkflowRendererRoute,
  type WorkflowStep,
} from '@beehexa/workflow-designer-core';
import type {
  PlaygroundCanonicalState,
  PlaygroundResolvedSnapshot,
} from './playgroundSession.js';
import { cloneOwned } from './ownedData.js';
import type {
  PlaygroundProfileStudioFocus,
  PlaygroundProfileStudioSession,
} from './profileStudios.js';
import type {
  PlaygroundSampleStep,
  PlaygroundSampleWorkflowEdit,
  SampleWorkflowCompositionSession,
} from './sampleWorkflowComposition.js';
import {
  compositionWorkspaceControls,
  profileStudioWorkspaceControls,
  registerHistoryPersistenceControls,
  registerHistoryAuthoringControls,
} from './workspaceSessionCoordination.js';

export const DEFAULT_PLAYGROUND_HISTORY_LIMIT = 100;
export const MAX_PLAYGROUND_HISTORY_LIMIT = 100;

export type PlaygroundHistoryTransitionKind = 'profile' | 'workflow' | 'replacement';

export type PlaygroundWorkspaceConflictInspection<
  TStep extends WorkflowStep = WorkflowStep,
> =
  | Readonly<{
      readonly kind: 'node-rule';
      readonly visual: WorkflowRendererNode<TStep>;
      readonly diagnostic: DesignerDiagnostic;
      readonly trace: Readonly<Record<string, unknown>>;
    }>
  | Readonly<{
      readonly kind: 'connectivity';
      readonly visual: WorkflowRendererRoute<TStep>;
      readonly diagnostic: DesignerDiagnostic;
      readonly trace: WorkflowRendererRoute<TStep>['connectionTrace'];
    }>
  | null;

export interface PlaygroundWorkspaceHistoryView<
  TStep extends PlaygroundSampleStep = PlaygroundSampleStep,
> {
  readonly revision: number;
  readonly snapshot: PlaygroundResolvedSnapshot<TStep>;
  readonly diagnostics: readonly DesignerDiagnostic[];
  readonly dirty: boolean;
  readonly canUndo: boolean;
  readonly canRedo: boolean;
  readonly undoDepth: number;
  readonly redoDepth: number;
  readonly inspection: PlaygroundWorkspaceConflictInspection<TStep>;
}

export type PlaygroundWorkspaceHistoryTransitionResult<
  TStep extends PlaygroundSampleStep = PlaygroundSampleStep,
> =
  | Readonly<{ readonly ok: true; readonly view: PlaygroundWorkspaceHistoryView<TStep> }>
  | Readonly<{
      readonly ok: false;
      readonly view: PlaygroundWorkspaceHistoryView<TStep>;
      readonly diagnostics: readonly DesignerDiagnostic[];
    }>;

export interface PlaygroundWorkspaceReplacementCandidate<
  TStep extends PlaygroundSampleStep = PlaygroundSampleStep,
> {
  readonly profile: unknown;
  readonly workflow: WorkflowDefinition<TStep>;
  readonly design: WorkflowDesign;
}

export interface PlaygroundWorkspaceReplacementPreview<
  TStep extends PlaygroundSampleStep = PlaygroundSampleStep,
> {
  readonly snapshot: PlaygroundResolvedSnapshot<TStep>;
  readonly diagnostics: readonly DesignerDiagnostic[];
}

export type PlaygroundWorkspaceReplacementPreviewResult<
  TStep extends PlaygroundSampleStep = PlaygroundSampleStep,
> =
  | Readonly<{
      readonly ok: true;
      readonly preview: PlaygroundWorkspaceReplacementPreview<TStep>;
    }>
  | Readonly<{
      readonly ok: false;
      readonly diagnostics: readonly DesignerDiagnostic[];
    }>;

export interface CreatePlaygroundWorkspaceHistorySessionOptions<
  TStep extends PlaygroundSampleStep = PlaygroundSampleStep,
> {
  readonly profileStudioSession: PlaygroundProfileStudioSession<TStep>;
  readonly compositionSession: SampleWorkflowCompositionSession<TStep>;
  readonly historyLimit?: number;
}

export interface PlaygroundWorkspaceHistorySession<
  TStep extends PlaygroundSampleStep = PlaygroundSampleStep,
> {
  readonly getView: () => PlaygroundWorkspaceHistoryView<TStep>;
  readonly applyProfile: (
    candidateProfile: unknown,
    focus: PlaygroundProfileStudioFocus,
  ) => Promise<PlaygroundWorkspaceHistoryTransitionResult<TStep>>;
  readonly applyWorkflow: (
    edit: PlaygroundSampleWorkflowEdit<TStep>,
  ) => Promise<PlaygroundWorkspaceHistoryTransitionResult<TStep>>;
  readonly setSelection: (
    selection: WorkflowNavigationSelection,
  ) => PlaygroundWorkspaceHistoryView<TStep>;
  readonly undo: () => Promise<PlaygroundWorkspaceHistoryTransitionResult<TStep>>;
  readonly redo: () => Promise<PlaygroundWorkspaceHistoryTransitionResult<TStep>>;
  readonly markClean: () => PlaygroundWorkspaceHistoryView<TStep>;
  readonly previewReplacement: (
    candidate: PlaygroundWorkspaceReplacementCandidate<TStep>,
  ) => Promise<PlaygroundWorkspaceReplacementPreviewResult<TStep>>;
  readonly replace: (
    preview: PlaygroundWorkspaceReplacementPreview<TStep>,
  ) => Promise<PlaygroundWorkspaceHistoryTransitionResult<TStep>>;
  readonly subscribe: (
    listener: (view: PlaygroundWorkspaceHistoryView<TStep>) => void,
  ) => () => void;
  readonly dispose: () => void;
}

type HistoryEntry<TStep extends PlaygroundSampleStep> = Readonly<{
  readonly kind: PlaygroundHistoryTransitionKind | null;
  readonly snapshot: PlaygroundResolvedSnapshot<TStep>;
  readonly portableProfile: DesignerProfile;
}>;

type PreviewCapability<TStep extends PlaygroundSampleStep> = Readonly<{
  readonly revision: number;
  readonly snapshot: PlaygroundResolvedSnapshot<TStep>;
}>;

const pathsEqual = (left: readonly string[], right: readonly string[]): boolean =>
  left.length === right.length && left.every((segment, index) => segment === right[index]);

const diagnostic = (
  code: string,
  safeMessage: string,
  sourcePath: readonly string[] = Object.freeze(['$']),
  safeDetails: Readonly<Record<string, DesignerProfileJsonValue>> = Object.freeze({}),
  phase: DesignerDiagnostic['phase'] = 'compatibility',
): DesignerDiagnostic => Object.freeze({
  schemaVersion: DESIGNER_DIAGNOSTIC_SCHEMA_VERSION,
  id: `designer:workspace-history:${JSON.stringify([code, sourcePath, safeDetails])}`,
  code,
  severity: 'error',
  phase,
  workflowPath: Object.freeze([]),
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
      Object.freeze([error.path]),
      Object.freeze(safeDetails),
      'profile',
    );
  }
  return diagnostic(
    'DESIGNER_PROFILE_INVALID_INPUT',
    'The replacement designer profile is invalid.',
    Object.freeze(['$']),
    Object.freeze({}),
    'profile',
  );
};

const selectionIdentity = (
  selection: WorkflowNavigationSelection,
): WorkflowNavigationIdentity | null => {
  if (selection.focus !== undefined) return selection.focus;
  return selection.nodes[0] ?? selection.routes[0] ?? null;
};

const conflictInspection = <TStep extends PlaygroundSampleStep>(
  snapshot: PlaygroundResolvedSnapshot<TStep>,
): PlaygroundWorkspaceConflictInspection<TStep> => {
  const identity = selectionIdentity(snapshot.state.selection);
  if (identity === null) return null;
  if (identity.kind === 'node') {
    const visual = snapshot.scene.nodes.find(candidate =>
      candidate.id === identity.id && pathsEqual(candidate.workflowPath, identity.workflowPath));
    if (visual === undefined) return null;
    const foundDiagnostic = snapshot.scene.diagnostics.find(candidate =>
      candidate.code === 'DESIGNER_NODE_RULE_MULTI_MATCH'
      && candidate.sourceStepIdentity === identity.id
      && pathsEqual(candidate.workflowPath, identity.workflowPath));
    if (foundDiagnostic === undefined) return null;
    return Object.freeze({
      kind: 'node-rule',
      visual,
      diagnostic: foundDiagnostic,
      trace: foundDiagnostic.safeDetails,
    });
  }
  const visual = snapshot.scene.routes.find(candidate =>
    candidate.id === identity.id && pathsEqual(candidate.workflowPath, identity.workflowPath));
  if (visual === undefined) return null;
  const foundDiagnostic = snapshot.scene.diagnostics.find(candidate =>
    candidate.code === 'DESIGNER_CONNECTIVITY_RULE_MULTI_MATCH'
    && candidate.routeId === identity.id
    && pathsEqual(candidate.workflowPath, identity.workflowPath));
  if (foundDiagnostic === undefined) return null;
  return Object.freeze({
    kind: 'connectivity',
    visual,
    diagnostic: foundDiagnostic,
    trace: visual.connectionTrace,
  });
};

const snapshotFromCompile = <TStep extends PlaygroundSampleStep>(
  profile: PlaygroundResolvedSnapshot<TStep>['state']['profile'],
  workflow: WorkflowDefinition<TStep>,
  design: WorkflowDesign,
  scene: PlaygroundResolvedSnapshot<TStep>['scene'],
): PlaygroundResolvedSnapshot<TStep> => {
  const state: PlaygroundCanonicalState<TStep> = Object.freeze({
    profile,
    workflow,
    design,
    selection: scene.selection,
    viewportTarget: design.viewport ?? null,
    diagnostics: scene.diagnostics,
  });
  return Object.freeze({ state, scene });
};
const inertValuesEqual = (left: unknown, right: unknown): boolean => {
  const pending: Array<readonly [unknown, unknown]> = [[left, right]];
  let compared = 0;
  while (pending.length > 0) {
    const pair = pending.pop()!;
    const [leftValue, rightValue] = pair;
    if (leftValue === rightValue) continue;
    if (leftValue === null || rightValue === null
      || typeof leftValue !== 'object' || typeof rightValue !== 'object') {
      return false;
    }
    compared += 1;
    if (compared > 100_000 || Array.isArray(leftValue) !== Array.isArray(rightValue)) {
      return false;
    }
    const leftKeys = Object.keys(leftValue).sort();
    const rightKeys = Object.keys(rightValue).sort();
    if (leftKeys.length !== rightKeys.length
      || leftKeys.some((key, index) => key !== rightKeys[index])) {
      return false;
    }
    for (const key of leftKeys) {
      pending.push([
        (leftValue as Readonly<Record<string, unknown>>)[key],
        (rightValue as Readonly<Record<string, unknown>>)[key],
      ]);
    }
  }
  return true;
};

const coordinatedSnapshotsEqual = <TStep extends PlaygroundSampleStep>(
  left: PlaygroundResolvedSnapshot<TStep>,
  right: PlaygroundResolvedSnapshot<TStep>,
): boolean => inertValuesEqual(
  Object.freeze({
    profile: left.state.profile,
    workflow: left.state.workflow,
    design: left.state.design,
    selection: left.state.selection,
    diagnostics: left.state.diagnostics,
  }),
  Object.freeze({
    profile: right.state.profile,
    workflow: right.state.workflow,
    design: right.state.design,
    selection: right.state.selection,
    diagnostics: right.state.diagnostics,
  }),
);


export const createPlaygroundWorkspaceHistorySession = <
  TStep extends PlaygroundSampleStep = PlaygroundSampleStep,
>(
  options: CreatePlaygroundWorkspaceHistorySessionOptions<TStep>,
): PlaygroundWorkspaceHistorySession<TStep> => {
  const historyLimit = options.historyLimit ?? DEFAULT_PLAYGROUND_HISTORY_LIMIT;
  if (!Number.isInteger(historyLimit)
    || historyLimit < 1
    || historyLimit > MAX_PLAYGROUND_HISTORY_LIMIT) {
    throw new TypeError(
      `Playground history limit must be an integer from 1 through ${MAX_PLAYGROUND_HISTORY_LIMIT}.`,
    );
  }

  const studioView = options.profileStudioSession.getView();
  const compositionView = options.compositionSession.getView();
  if (studioView === null || compositionView === null) {
    throw new TypeError('Profile studio and composition sessions must be open before history construction.');
  }
  const profileControls = profileStudioWorkspaceControls<TStep>(options.profileStudioSession);
  const compositionControls = compositionWorkspaceControls<TStep>(options.compositionSession);
  if (profileControls === null || compositionControls === null) {
    throw new TypeError('Playground sessions do not support canonical workspace coordination.');
  }
  if (studioView.snapshot !== compositionView.snapshot
    && !coordinatedSnapshotsEqual(studioView.snapshot, compositionView.snapshot)) {
    throw new TypeError(
      'Profile studio and composition sessions must expose one coordinated current snapshot.',
    );
  }

  let currentSnapshot = studioView.snapshot;
  const initialPortableProfile =
    profileControls.getPortableProfileSource(currentSnapshot) as DesignerProfile | null;
  if (initialPortableProfile === null) {
    throw new TypeError('The profile studio session does not retain the accepted portable profile source.');
  }
  let currentPortableProfile: DesignerProfile = initialPortableProfile;
  const portableProfileSources = new WeakMap<object, DesignerProfile>();
  portableProfileSources.set(currentSnapshot, currentPortableProfile);
  let cleanBaseline = currentSnapshot;
  let revision = 0;
  let cursor = 0;
  let disposed = false;
  const entries: HistoryEntry<TStep>[] = [Object.freeze({
    kind: null,
    snapshot: currentSnapshot,
    portableProfile: currentPortableProfile,
  })];
  const listeners = new Set<(view: PlaygroundWorkspaceHistoryView<TStep>) => void>();
  const previewCapabilities = new WeakMap<object, PreviewCapability<TStep>>();
  let transitionQueue: Promise<void> = Promise.resolve();

  const commitInitialProfile = profileControls.prepareSnapshotAdoption(currentSnapshot);
  const commitInitialComposition = compositionControls.prepareSnapshotAdoption(currentSnapshot);
  profileControls.setWorkspaceSnapshotProvider(() => currentSnapshot);
  compositionControls.setProfileProvider(() => currentSnapshot.state.profile);
  commitInitialProfile();
  commitInitialComposition();

  const createView = (): PlaygroundWorkspaceHistoryView<TStep> => Object.freeze({
    revision,
    snapshot: currentSnapshot,
    diagnostics: currentSnapshot.scene.diagnostics,
    dirty: currentSnapshot.state.profile !== cleanBaseline.state.profile
      || currentSnapshot.state.workflow !== cleanBaseline.state.workflow
      || currentSnapshot.state.design !== cleanBaseline.state.design,
    canUndo: cursor > 0,
    canRedo: cursor + 1 < entries.length,
    undoDepth: cursor,
    redoDepth: entries.length - cursor - 1,
    inspection: conflictInspection(currentSnapshot),
  });

  let view = createView();

  const refresh = (notify: boolean): PlaygroundWorkspaceHistoryView<TStep> => {
    view = createView();
    if (notify) {
      profileControls.notify();
      compositionControls.notify();
      for (const listener of listeners) listener(view);
    }
    return view;
  };

  const adopt = (
    snapshot: PlaygroundResolvedSnapshot<TStep>,
    portableProfile: DesignerProfile,
    focus?: PlaygroundProfileStudioFocus,
  ): void => {
    const commitProfile = profileControls.prepareSnapshotAdoption(snapshot, focus, portableProfile, revision + 1);
    const commitComposition = compositionControls.prepareSnapshotAdoption(snapshot, revision + 1);
    commitProfile();
    commitComposition();
    currentSnapshot = snapshot;
    currentPortableProfile = portableProfile;
  };

  const failure = (
    diagnostics: readonly DesignerDiagnostic[],
  ): PlaygroundWorkspaceHistoryTransitionResult<TStep> => Object.freeze({
    ok: false,
    view,
    diagnostics,
  });

  const unavailable = (code: string, safeMessage: string): PlaygroundWorkspaceHistoryTransitionResult<TStep> =>
    failure(Object.freeze([diagnostic(code, safeMessage)]));

  const enqueue = <T>(operation: () => Promise<T> | T): Promise<T> => {
    const task = transitionQueue.then(operation);
    transitionQueue = task.then(() => undefined, () => undefined);
    return task;
  };

  const record = (
    snapshot: PlaygroundResolvedSnapshot<TStep>,
    kind: PlaygroundHistoryTransitionKind,
    portableProfile: DesignerProfile,
    focus?: PlaygroundProfileStudioFocus,
  ): PlaygroundWorkspaceHistoryView<TStep> => {
    portableProfileSources.set(snapshot, portableProfile);
    adopt(snapshot, portableProfile, focus);
    entries.splice(cursor + 1);
    entries.push(Object.freeze({ kind, snapshot, portableProfile }));
    cursor = entries.length - 1;
    while (entries.length - 1 > historyLimit) {
      entries.shift();
      cursor -= 1;
    }
    revision += 1;
    return refresh(true);
  };

  const applyProfile = (
    candidateProfile: unknown,
    focus: PlaygroundProfileStudioFocus,
    queued = true,
  ): Promise<PlaygroundWorkspaceHistoryTransitionResult<TStep>> => {
    let admitted:
      | Readonly<{ readonly ok: true; readonly profile: unknown; readonly focus: PlaygroundProfileStudioFocus }>
      | Readonly<{ readonly ok: false; readonly diagnostics: readonly DesignerDiagnostic[] }>;
    try {
      admitted = Object.freeze({
        ok: true,
        profile: cloneOwned(candidateProfile),
        focus: cloneOwned(focus),
      });
    } catch {
      admitted = Object.freeze({
        ok: false,
        diagnostics: Object.freeze([diagnostic(
          'DESIGNER_PLAYGROUND_HISTORY_INPUT_INVALID',
          'The profile history input must contain inert owned data.',
        )]),
      });
    }
    const operation = async (): Promise<PlaygroundWorkspaceHistoryTransitionResult<TStep>> => {
      if (disposed) {
        return unavailable(
          'DESIGNER_PLAYGROUND_HISTORY_DISPOSED',
          'The workspace history session is disposed.',
        );
      }
      if (!admitted.ok) return failure(admitted.diagnostics);
      const result = await profileControls.prepareProfile(admitted.profile, admitted.focus);
      if (disposed) {
        return unavailable(
          'DESIGNER_PLAYGROUND_HISTORY_DISPOSED',
          'The workspace history session is disposed.',
        );
      }
      if (!result.ok) return failure(result.diagnostics);
      const portableProfile = profileControls.getPortableProfileSource(result.view.snapshot);
      if (portableProfile === null) {
        return unavailable(
          'DESIGNER_PLAYGROUND_PROFILE_SOURCE_UNAVAILABLE',
          'The accepted portable profile source is unavailable.',
        );
      }
      return Object.freeze({
        ok: true,
        view: record(result.view.snapshot, 'profile', portableProfile as DesignerProfile, admitted.focus),
      });
    };
    return queued ? enqueue(operation) : operation();
  };

  const applyWorkflow = (
    edit: PlaygroundSampleWorkflowEdit<TStep>,
    queued = true,
  ): Promise<PlaygroundWorkspaceHistoryTransitionResult<TStep>> => {
    let admitted:
      | Readonly<{ readonly ok: true; readonly edit: PlaygroundSampleWorkflowEdit<TStep> }>
      | Readonly<{ readonly ok: false; readonly diagnostics: readonly DesignerDiagnostic[] }>;
    try {
      admitted = Object.freeze({ ok: true, edit: cloneOwned(edit) });
    } catch {
      admitted = Object.freeze({
        ok: false,
        diagnostics: Object.freeze([diagnostic(
          'DESIGNER_PLAYGROUND_HISTORY_INPUT_INVALID',
          'The workflow history input must contain inert owned data.',
        )]),
      });
    }
    const operation = async (): Promise<PlaygroundWorkspaceHistoryTransitionResult<TStep>> => {
      if (disposed) {
        return unavailable(
          'DESIGNER_PLAYGROUND_HISTORY_DISPOSED',
          'The workspace history session is disposed.',
        );
      }
      if (!admitted.ok) return failure(admitted.diagnostics);
      const result = await compositionControls.prepareWorkflow(admitted.edit);
      if (disposed) {
        return unavailable(
          'DESIGNER_PLAYGROUND_HISTORY_DISPOSED',
          'The workspace history session is disposed.',
        );
      }
      if (!result.ok) return failure(result.diagnostics);
      return Object.freeze({
        ok: true,
        view: record(result.view.snapshot, 'workflow', currentPortableProfile),
      });
    };
    return queued ? enqueue(operation) : operation();
  };

  const moveCursor = (
    direction: -1 | 1,
  ): Promise<PlaygroundWorkspaceHistoryTransitionResult<TStep>> => enqueue(() => {
    if (disposed) {
      return unavailable(
        'DESIGNER_PLAYGROUND_HISTORY_DISPOSED',
        'The workspace history session is disposed.',
      );
    }
    const nextCursor = cursor + direction;
    if (nextCursor < 0 || nextCursor >= entries.length) {
      return unavailable(
        direction < 0
          ? 'DESIGNER_PLAYGROUND_HISTORY_UNDO_UNAVAILABLE'
          : 'DESIGNER_PLAYGROUND_HISTORY_REDO_UNAVAILABLE',
        direction < 0 ? 'There is no transition to undo.' : 'There is no transition to redo.',
      );
    }
    adopt(entries[nextCursor]!.snapshot, entries[nextCursor]!.portableProfile);
    cursor = nextCursor;
    revision += 1;
    return Object.freeze({ ok: true, view: refresh(true) });
  });

  const admittedReplacementSources = new WeakMap<object, DesignerProfile>();

  const previewReplacement = (
    candidate: PlaygroundWorkspaceReplacementCandidate<TStep>,
  ): Promise<PlaygroundWorkspaceReplacementPreviewResult<TStep>> => {
    let admitted:
      | Readonly<{
          readonly ok: true;
          readonly profile: PlaygroundResolvedSnapshot<TStep>['state']['profile'];
          readonly workflow: WorkflowDefinition<TStep>;
          readonly design: WorkflowDesign;
          readonly portableProfile: DesignerProfile;
        }>
      | Readonly<{ readonly ok: false; readonly diagnostics: readonly DesignerDiagnostic[] }>;
    try {
      const envelope = cloneOwned(candidate);
      const portableProfile = envelope.profile as DesignerProfile;
      admitted = Object.freeze({
        ok: true,
        profile: compileDesignerProfile(portableProfile),
        portableProfile,
        workflow: envelope.workflow,
        design: envelope.design,
      });
    } catch (error) {
      admitted = Object.freeze({
        ok: false,
        diagnostics: Object.freeze([validationDiagnostic(error)]),
      });
    }
    const disposedPreviewResult: PlaygroundWorkspaceReplacementPreviewResult<TStep> =
      Object.freeze({
        ok: false,
        diagnostics: Object.freeze([diagnostic(
          'DESIGNER_PLAYGROUND_HISTORY_DISPOSED',
          'The workspace history session is disposed.',
        )]),
      });
    return enqueue(async () => {
      if (disposed) return disposedPreviewResult;
      if (!admitted.ok) return Object.freeze({ ok: false, diagnostics: admitted.diagnostics });
      let result;
      try {
        result = await compile({
          profile: admitted.profile,
          workflow: admitted.workflow,
          design: admitted.design,
          registrations: profileControls.getRegistrations(),
        });
      } catch {
        if (disposed) return disposedPreviewResult;
        return Object.freeze({
          ok: false,
          diagnostics: Object.freeze([diagnostic(
            'DESIGNER_PLAYGROUND_REPLACEMENT_COMPILE_FAILED',
            'The replacement candidate could not be compiled.',
          )]),
        });
      }
      if (disposed) return disposedPreviewResult;
      if (!result.ok) return Object.freeze({ ok: false, diagnostics: result.diagnostics });
      const snapshot = snapshotFromCompile(
        admitted.profile,
        admitted.workflow,
        admitted.design,
        result.scene,
      );
      const preview: PlaygroundWorkspaceReplacementPreview<TStep> = Object.freeze({
        snapshot,
        diagnostics: snapshot.scene.diagnostics,
      });
      previewCapabilities.set(preview, Object.freeze({ revision, snapshot }));
      admittedReplacementSources.set(preview, admitted.portableProfile);
      return Object.freeze({ ok: true, preview });
    });
  };

  const replace = (
    preview: PlaygroundWorkspaceReplacementPreview<TStep>,
  ): Promise<PlaygroundWorkspaceHistoryTransitionResult<TStep>> => enqueue(() => {
    if (disposed) {
      return unavailable(
        'DESIGNER_PLAYGROUND_HISTORY_DISPOSED',
        'The workspace history session is disposed.',
      );
    }
    const capability = preview !== null && typeof preview === 'object'
      ? previewCapabilities.get(preview)
      : undefined;
    if (capability === undefined
      || capability.revision !== revision
      || capability.snapshot !== preview.snapshot) {
      return unavailable(
        'DESIGNER_PLAYGROUND_REPLACEMENT_PREVIEW_INVALID',
        'Replacement requires a current successful preview from this workspace history session.',
      );
    }
    const portableProfile = admittedReplacementSources.get(preview);
    if (portableProfile === undefined) {
      return unavailable(
        'DESIGNER_PLAYGROUND_REPLACEMENT_PREVIEW_INVALID',
        'Replacement requires a retained portable profile source.',
      );
    }
    previewCapabilities.delete(preview);
    admittedReplacementSources.delete(preview);
    return Object.freeze({
      ok: true,
      view: record(capability.snapshot, 'replacement', portableProfile),
    });
  });

  const session: PlaygroundWorkspaceHistorySession<TStep> = Object.freeze({
    getView: () => view,
    applyProfile,
    applyWorkflow,
    setSelection: (selection: WorkflowNavigationSelection): PlaygroundWorkspaceHistoryView<TStep> => {
      if (disposed) throw new Error('The workspace history session is disposed.');
      const composition = options.compositionSession.setSelection(cloneOwned(selection));
      currentSnapshot = composition.snapshot;
      portableProfileSources.set(currentSnapshot, currentPortableProfile);
      profileControls.prepareSnapshotAdoption(currentSnapshot)();
      return refresh(true);
    },
    undo: () => moveCursor(-1),
    redo: () => moveCursor(1),
    markClean: (): PlaygroundWorkspaceHistoryView<TStep> => {
      if (disposed) throw new Error('The workspace history session is disposed.');
      cleanBaseline = currentSnapshot;
      return refresh(true);
    },
    previewReplacement,
    replace,
    subscribe: (listener: (nextView: PlaygroundWorkspaceHistoryView<TStep>) => void): (() => void) => {
      if (disposed) return () => undefined;
      listeners.add(listener);
      let subscribed = true;
      return () => {
        if (!subscribed) return;
        subscribed = false;
        listeners.delete(listener);
      };
    },
    dispose: (): void => {
      if (disposed) return;
      disposed = true;
      listeners.clear();
      profileControls.setWorkspaceSnapshotProvider(() => null);
      compositionControls.setProfileProvider(() => currentSnapshot.state.profile);
    },
  });
  profileControls.bindProfileWriter(async (candidate, focus) => {
    const result = await applyProfile(candidate, focus);
    return result.ok
      ? Object.freeze({ ok: true as const, view: options.profileStudioSession.getView()! })
      : Object.freeze({ ok: false as const, view: options.profileStudioSession.getView(), diagnostics: result.diagnostics });
  });
  compositionControls.bindWorkflowWriter(async edit => {
    const result = await applyWorkflow(edit);
    return result.ok
      ? Object.freeze({ ok: true as const, view: options.compositionSession.getView()! })
      : Object.freeze({ ok: false as const, view: options.compositionSession.getView(), diagnostics: result.diagnostics });
  });
  const writer = Object.freeze({
    applyProfile: (candidate: unknown, focus: PlaygroundProfileStudioFocus) => applyProfile(candidate, focus, false),
    applyWorkflow: (edit: PlaygroundSampleWorkflowEdit<TStep>) => applyWorkflow(edit, false),
  });
  registerHistoryAuthoringControls(session, Object.freeze({
    run: <T>(operation: (controls: typeof writer) => Promise<T>): Promise<T> => enqueue(() => operation(writer)),
  }));
  registerHistoryPersistenceControls(session, Object.freeze({
    getPortableActive: (snapshot: PlaygroundResolvedSnapshot<TStep>) => {
      const portableProfile = portableProfileSources.get(snapshot);
      if (portableProfile === undefined) {
        throw new TypeError('The history snapshot has no retained portable profile source.');
      }
      return Object.freeze({
        profile: portableProfile,
        workflow: snapshot.state.workflow,
        design: snapshot.state.design,
      });
    },
  }));

  return session;
};
