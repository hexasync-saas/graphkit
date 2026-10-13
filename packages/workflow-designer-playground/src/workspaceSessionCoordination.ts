import type {
  CompiledDesignerProfile,
  DesignerRegistration,
  DesignerProfile,
  WorkflowStep,
} from '@beehexa/workflow-designer-core';
import type { PlaygroundResolvedSnapshot } from './playgroundSession.js';
import type { PlaygroundProfileStudioSession, PlaygroundProfileStudioFocus } from './profileStudios.js';
import type { PlaygroundSampleStep, SampleWorkflowCompositionSession } from './sampleWorkflowComposition.js';
import type { PlaygroundWorkspaceHistorySession } from './workspaceHistory.js';

export interface ProfileStudioWorkspaceControls<
  TStep extends WorkflowStep = WorkflowStep,
> {
  readonly prepareProfile: PlaygroundProfileStudioSession<TStep>['applyProfile'];
  readonly bindProfileWriter: (writer: PlaygroundProfileStudioSession<TStep>['applyProfile']) => void;
  readonly notify: () => void;
  readonly setWorkspaceSnapshotProvider: (
    provider: () => PlaygroundResolvedSnapshot<TStep> | null,
  ) => void;
  readonly prepareSnapshotAdoption: (
    snapshot: PlaygroundResolvedSnapshot<TStep>,
    focus?: PlaygroundProfileStudioFocus,
    portableSource?: DesignerProfile,
    revision?: number,
  ) => () => void;
  readonly getPortableProfileSource: (
    snapshot: PlaygroundResolvedSnapshot<TStep>,
  ) => unknown | null;
  readonly getRegistrations: () => readonly DesignerRegistration[];
  readonly subscribe: (
    listener: (snapshot: PlaygroundResolvedSnapshot<TStep>) => void,
  ) => () => void;
}

export interface CompositionWorkspaceControls<
  TStep extends PlaygroundSampleStep = PlaygroundSampleStep,
> {
  readonly prepareWorkflow: SampleWorkflowCompositionSession<TStep>['apply'];
  readonly bindWorkflowWriter: (writer: SampleWorkflowCompositionSession<TStep>['apply']) => void;
  readonly notify: () => void;
  readonly setProfileProvider: (
    provider: () => CompiledDesignerProfile,
  ) => void;
  readonly prepareSnapshotAdoption: (
    snapshot: PlaygroundResolvedSnapshot<TStep>,
    revision?: number,
  ) => () => void;
  readonly subscribe: (
    listener: (snapshot: PlaygroundResolvedSnapshot<TStep>) => void,
  ) => () => void;
}
export interface HistoryPersistenceControls<TStep extends WorkflowStep = WorkflowStep> {
  readonly getPortableActive: (
    snapshot: PlaygroundResolvedSnapshot<TStep>,
  ) => Readonly<{
    readonly profile: unknown;
    readonly workflow: PlaygroundResolvedSnapshot<TStep>['state']['workflow'];
    readonly design: PlaygroundResolvedSnapshot<TStep>['state']['design'];
  }>;
}


const profileControls = new WeakMap<object, unknown>();
const compositionControls = new WeakMap<object, unknown>();
const historyControls = new WeakMap<object, unknown>();
const authoringControls = new WeakMap<object, unknown>();

/** Commands and Undo/Redo enter the same queue; writers here already run inside that queue. */
export interface HistoryAuthoringControls<TStep extends PlaygroundSampleStep> {
  readonly run: <T>(operation: (writer: Pick<PlaygroundWorkspaceHistorySession<TStep>, 'applyProfile' | 'applyWorkflow'>) => Promise<T>) => Promise<T>;
}

export const registerHistoryAuthoringControls = <TStep extends PlaygroundSampleStep>(
  session: object,
  controls: HistoryAuthoringControls<TStep>,
): void => {
  authoringControls.set(session, controls);
};

export const historyAuthoringControls = <TStep extends PlaygroundSampleStep>(
  session: object,
): HistoryAuthoringControls<TStep> | null =>
  (authoringControls.get(session) as HistoryAuthoringControls<TStep> | undefined) ?? null;


export const registerProfileStudioWorkspaceControls = <TStep extends WorkflowStep>(
  session: object,
  controls: ProfileStudioWorkspaceControls<TStep>,
): void => {
  profileControls.set(session, controls);
};

export const profileStudioWorkspaceControls = <TStep extends WorkflowStep>(
  session: object,
): ProfileStudioWorkspaceControls<TStep> | null =>
  (profileControls.get(session) as ProfileStudioWorkspaceControls<TStep> | undefined) ?? null;

export const registerCompositionWorkspaceControls = <TStep extends PlaygroundSampleStep>(
  session: object,
  controls: CompositionWorkspaceControls<TStep>,
): void => {
  compositionControls.set(session, controls);
};

export const compositionWorkspaceControls = <TStep extends PlaygroundSampleStep>(
  session: object,
): CompositionWorkspaceControls<TStep> | null =>
  (compositionControls.get(session) as CompositionWorkspaceControls<TStep> | undefined) ?? null;


export const registerHistoryPersistenceControls = <TStep extends WorkflowStep>(
  session: object,
  controls: HistoryPersistenceControls<TStep>,
): void => {
  historyControls.set(session, controls);
};

export const historyPersistenceControls = <TStep extends WorkflowStep>(
  session: object,
): HistoryPersistenceControls<TStep> | null =>
  (historyControls.get(session) as HistoryPersistenceControls<TStep> | undefined) ?? null;