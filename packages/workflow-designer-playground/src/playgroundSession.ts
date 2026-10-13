/**
 * The framework-free half of the playground: canonical state, the renderer-adapter contract, the
 * transactional session, the side-by-side parity session and the parity corpus comparison.
 *
 * ⛔ FRAMEWORK-FREE IS THE WHOLE POINT (Story 9.3). Every per-framework subpath (`./react`, `./vue`,
 * `./vanilla`) re-exports this module; an import of `react`, `vue`, a renderer package or `./index.js`
 * added here puts a framework into every one of them, and `check:consumer-entries` fails naming the chain.
 */
import {
  DESIGNER_DIAGNOSTIC_SCHEMA_VERSION,
  type CompiledDesignerProfile,
  type DesignerDiagnostic,
  type ViewportDesign,
  type WorkflowDefinition,
  type WorkflowDesign,
  type WorkflowInteractionContextMap,
  type WorkflowInteractionKind,
  type WorkflowNavigationSelection,
  type WorkflowRendererScene,
  type WorkflowStep,
} from '@beehexa/workflow-designer-core';
import {
  createIdempotentMountHandle,
} from './rendererAdapterSupport.js';

export type PlaygroundRendererMode = 'vue' | 'react' | 'vanilla';

export interface PlaygroundCanonicalState<TStep extends WorkflowStep = WorkflowStep> {
  readonly profile: CompiledDesignerProfile;
  readonly workflow: WorkflowDefinition<TStep>;
  readonly design: WorkflowDesign;
  readonly selection: WorkflowNavigationSelection;
  readonly viewportTarget: ViewportDesign | null;
  readonly diagnostics: readonly DesignerDiagnostic[];
}

export interface PlaygroundResolvedSnapshot<TStep extends WorkflowStep = WorkflowStep> {
  readonly state: PlaygroundCanonicalState<TStep>;
  readonly scene: WorkflowRendererScene<TStep>;
}

export interface PlaygroundRendererMountInput<TStep extends WorkflowStep = WorkflowStep>
  extends PlaygroundResolvedSnapshot<TStep> {
  readonly mode: PlaygroundRendererMode;
  readonly container: Element;
}

export interface PlaygroundRendererMountHandle {
  readonly dispose: () => void;
}

export interface PlaygroundRendererAdapter<TStep extends WorkflowStep = WorkflowStep> {
  readonly mode: PlaygroundRendererMode;
  readonly mount: (
    input: PlaygroundRendererMountInput<TStep>,
  ) => PlaygroundRendererMountHandle | Promise<PlaygroundRendererMountHandle>;
}

export type PlaygroundActivationResult<TStep extends WorkflowStep = WorkflowStep> =
  | Readonly<{
      readonly ok: true;
      readonly mode: PlaygroundRendererMode;
      readonly snapshot: PlaygroundResolvedSnapshot<TStep>;
    }>
  | Readonly<{
      readonly ok: false;
      readonly mode: PlaygroundRendererMode;
      readonly activeMode: PlaygroundRendererMode | null;
      readonly snapshot: PlaygroundResolvedSnapshot<TStep>;
      readonly diagnostic: DesignerDiagnostic;
    }>;

export interface CreatePlaygroundSessionOptions<TStep extends WorkflowStep = WorkflowStep> {
  readonly container: Element;
  readonly snapshot: PlaygroundResolvedSnapshot<TStep>;
  readonly adapters: Readonly<Record<PlaygroundRendererMode, PlaygroundRendererAdapter<TStep>>>;
}

export interface PlaygroundSession<TStep extends WorkflowStep = WorkflowStep> {
  readonly getSnapshot: () => PlaygroundResolvedSnapshot<TStep>;
  readonly getActiveMode: () => PlaygroundRendererMode | null;
  readonly activate: (mode: PlaygroundRendererMode) => Promise<PlaygroundActivationResult<TStep>>;
  readonly updateSharedSnapshot: (
    snapshot: PlaygroundResolvedSnapshot<TStep>,
  ) => Promise<PlaygroundResolvedSnapshot<TStep>>;
  readonly dispose: () => void;
}

export type PlaygroundParityModes =
  | readonly [PlaygroundRendererMode, PlaygroundRendererMode]
  | readonly [PlaygroundRendererMode, PlaygroundRendererMode, PlaygroundRendererMode];

export interface PlaygroundParityDimensions {
  readonly width: number;
  readonly height: number;
}

export interface PlaygroundParityVisualEnvironment {
  readonly colorScheme: 'light' | 'dark';
  readonly reducedMotion: boolean;
  readonly deviceScaleFactor: number;
  readonly locale: string;
  readonly timeZone: string;
  readonly fontFamily: string;
  readonly clock: string;
  readonly animations: 'disabled';
}

export interface PlaygroundParityPaneMountInput<TStep extends WorkflowStep = WorkflowStep>
  extends PlaygroundRendererMountInput<TStep> {
  readonly dimensions: PlaygroundParityDimensions;
  readonly environment: PlaygroundParityVisualEnvironment;
  readonly updateSharedSnapshot: (
    snapshot: PlaygroundResolvedSnapshot<TStep>,
  ) => Promise<PlaygroundParityTransitionResult<TStep>>;
}

export interface PlaygroundParityRendererAdapter<TStep extends WorkflowStep = WorkflowStep> {
  readonly mode: PlaygroundRendererMode;
  readonly mount: (
    input: PlaygroundParityPaneMountInput<TStep>,
  ) => PlaygroundRendererMountHandle | Promise<PlaygroundRendererMountHandle>;
}

export interface PlaygroundParityPaneView<TStep extends WorkflowStep = WorkflowStep> {
  readonly mode: PlaygroundRendererMode;
  readonly state: PlaygroundCanonicalState<TStep>;
  readonly scene: WorkflowRendererScene<TStep>;
  readonly dimensions: PlaygroundParityDimensions;
  readonly environment: PlaygroundParityVisualEnvironment;
}

export interface PlaygroundParityViewModel<TStep extends WorkflowStep = WorkflowStep> {
  readonly snapshot: PlaygroundResolvedSnapshot<TStep>;
  readonly dimensions: PlaygroundParityDimensions;
  readonly environment: PlaygroundParityVisualEnvironment;
  readonly panes: readonly PlaygroundParityPaneView<TStep>[];
}

export type PlaygroundParityTransitionResult<TStep extends WorkflowStep = WorkflowStep> =
  | Readonly<{ readonly ok: true; readonly view: PlaygroundParityViewModel<TStep> }>
  | Readonly<{
      readonly ok: false;
      readonly failedMode: PlaygroundRendererMode;
      readonly view: PlaygroundParityViewModel<TStep> | null;
      readonly diagnostic: DesignerDiagnostic;
    }>;

export interface CreatePlaygroundParitySessionOptions<
  TStep extends WorkflowStep = WorkflowStep,
> {
  readonly container: Element;
  readonly modes: PlaygroundParityModes;
  readonly snapshot: PlaygroundResolvedSnapshot<TStep>;
  readonly dimensions: PlaygroundParityDimensions;
  readonly environment: PlaygroundParityVisualEnvironment;
  readonly adapters: Readonly<
    Record<PlaygroundRendererMode, PlaygroundParityRendererAdapter<TStep>>
  >;
}

export interface PlaygroundParitySession<TStep extends WorkflowStep = WorkflowStep> {
  readonly open: () => Promise<PlaygroundParityTransitionResult<TStep>>;
  readonly getView: () => PlaygroundParityViewModel<TStep> | null;
  readonly updateSharedSnapshot: (
    snapshot: PlaygroundResolvedSnapshot<TStep>,
  ) => Promise<PlaygroundParityTransitionResult<TStep>>;
  readonly dispose: () => void;
}

export interface PlaygroundParityRendererInteraction<
  TStep extends WorkflowStep = WorkflowStep,
> {
  readonly mode: PlaygroundRendererMode;
  readonly kind: WorkflowInteractionKind;
  readonly context: WorkflowInteractionContextMap<TStep>[WorkflowInteractionKind];
  readonly state: PlaygroundCanonicalState<TStep>;
  readonly scene: WorkflowRendererScene<TStep>;
  readonly viewportTarget: ViewportDesign | null;
}

export interface PlaygroundParityViewportApplication {
  readonly mode: PlaygroundRendererMode;
  readonly container: Element;
  readonly viewportTarget: ViewportDesign | null;
  readonly dimensions: PlaygroundParityDimensions;
  readonly environment: PlaygroundParityVisualEnvironment;
}

export interface PlaygroundParityRendererBridge<
  TStep extends WorkflowStep = WorkflowStep,
> {
  readonly resolveSharedSnapshot: (
    interaction: PlaygroundParityRendererInteraction<TStep>,
  ) => PlaygroundResolvedSnapshot<TStep> | null
    | PromiseLike<PlaygroundResolvedSnapshot<TStep> | null>;
  readonly applyCanonicalViewport: (
    input: PlaygroundParityViewportApplication,
  ) => void | PromiseLike<void>;
}

export type PlaygroundParityComparable =
  | null
  | boolean
  | number
  | string
  | readonly PlaygroundParityComparable[]
  | Readonly<{ readonly [key: string]: PlaygroundParityComparable }>;

export interface PlaygroundParityCorpusCase {
  readonly fixtureId: string;
  readonly expected: PlaygroundParityComparable;
  readonly renderers: Readonly<
    Partial<Record<PlaygroundRendererMode, PlaygroundParityComparable>>
  >;
}

export interface PlaygroundParityMismatch {
  readonly id: string;
  readonly fixtureId: string;
  readonly renderer: PlaygroundRendererMode;
  readonly path: string;
  readonly expectedFingerprint: string;
  readonly actualFingerprint: string;
}

const PLAYGROUND_RENDERER_MOUNT_FAILED = 'DESIGNER_PLAYGROUND_RENDERER_MOUNT_FAILED';

export const createPlaygroundRendererMountDiagnostic = (
  input: Readonly<{
    readonly adapter: PlaygroundRendererMode;
    readonly workflowPath: readonly string[];
  }>,
): DesignerDiagnostic => {
  const workflowPath = Object.freeze([...input.workflowPath]);
  const safeDetails = Object.freeze({ adapter: input.adapter });
  return Object.freeze({
    schemaVersion: DESIGNER_DIAGNOSTIC_SCHEMA_VERSION,
    id: `designer:compatibility:playground-renderer-mount:${JSON.stringify([
      PLAYGROUND_RENDERER_MOUNT_FAILED,
      workflowPath,
      input.adapter,
    ])}`,
    code: PLAYGROUND_RENDERER_MOUNT_FAILED,
    severity: 'error',
    phase: 'compatibility',
    workflowPath,
    safeMessage: 'The selected playground renderer could not be mounted.',
    safeDetails,
  });
};

const withPlaygroundFailureDiagnostic = <TStep extends WorkflowStep>(
  snapshot: PlaygroundResolvedSnapshot<TStep>,
  candidate: DesignerDiagnostic,
): Readonly<{
  readonly snapshot: PlaygroundResolvedSnapshot<TStep>;
  readonly diagnostic: DesignerDiagnostic;
}> => {
  const existing = snapshot.state.diagnostics.find(diagnostic => diagnostic.id === candidate.id);
  if (existing !== undefined) return Object.freeze({ snapshot, diagnostic: existing });

  const diagnostics = Object.freeze([...snapshot.state.diagnostics, candidate]);
  const state: PlaygroundCanonicalState<TStep> = Object.freeze({
    ...snapshot.state,
    diagnostics,
  });
  const scene: WorkflowRendererScene<TStep> = Object.freeze({
    ...snapshot.scene,
    diagnostics,
  });
  return Object.freeze({
    snapshot: Object.freeze({ state, scene }),
    diagnostic: candidate,
  });
};

const disposePlaygroundMount = (
  mounted: Readonly<{
    readonly container: Element;
    readonly handle: PlaygroundRendererMountHandle;
  }>,
): void => {
  try {
    mounted.handle.dispose();
  } catch {
    // A renderer cannot make the playground's mode-switch path expose its private disposal failure.
  }
  mounted.container.remove();
};

const validatePlaygroundSnapshot = <TStep extends WorkflowStep>(
  snapshot: PlaygroundResolvedSnapshot<TStep>,
): void => {
  if (snapshot.state.selection !== snapshot.scene.selection) {
    throw new TypeError('Playground state and renderer scene must share one selection object.');
  }
  if (snapshot.state.diagnostics !== snapshot.scene.diagnostics) {
    throw new TypeError('Playground state and renderer scene must share one diagnostics array.');
  }
};

export const createPlaygroundSession = <TStep extends WorkflowStep = WorkflowStep>(
  options: CreatePlaygroundSessionOptions<TStep>,
): PlaygroundSession<TStep> => {
  validatePlaygroundSnapshot(options.snapshot);
  for (const mode of ['vue', 'react', 'vanilla'] as const) {
    if (options.adapters[mode].mode !== mode) {
      throw new TypeError(
        `Playground renderer adapter "${mode}" is registered with mode "${options.adapters[mode].mode}".`,
      );
    }
  }
  let currentSnapshot = options.snapshot;
  let activeMode: PlaygroundRendererMode | null = null;
  let committed: Readonly<{
    readonly container: Element;
    readonly handle: PlaygroundRendererMountHandle;
  }> | null = null;
  let disposed = false;
  let activationTail: Promise<void> = Promise.resolve();

  const activateTransaction = async (
    mode: PlaygroundRendererMode,
    snapshot: PlaygroundResolvedSnapshot<TStep> = currentSnapshot,
    publishFailureDiagnostic = true,
  ): Promise<PlaygroundActivationResult<TStep>> => {
    if (disposed) throw new Error('Playground session is disposed.');
    const adapter = options.adapters[mode];
    const candidate = options.container.ownerDocument.createElement('div');
    candidate.style.width = '100%';
    candidate.style.height = '100%';
    candidate.style.minWidth = '0';
    candidate.style.minHeight = '0';
    const input: PlaygroundRendererMountInput<TStep> = Object.freeze({
      mode,
      container: candidate,
      state: snapshot.state,
      scene: snapshot.scene,
    });
    let candidateHandle: PlaygroundRendererMountHandle | null = null;
    try {
      const mountedHandle = await adapter.mount(input);
      if (
        mountedHandle === null
        || typeof mountedHandle !== 'object'
        || typeof mountedHandle.dispose !== 'function'
      ) {
        throw new TypeError(`Playground renderer adapter "${mode}" returned an invalid mount handle.`);
      }
      candidateHandle = createIdempotentMountHandle(() => mountedHandle.dispose());
      if (disposed) throw new Error('Playground session is disposed.');

      const previous = committed;
      const previousMode = activeMode;
      const published = Object.freeze({ container: candidate, handle: candidateHandle });
      committed = published;
      activeMode = mode;
      try {
        options.container.replaceChildren(candidate);
      } catch (cause) {
        if (committed === published) {
          committed = previous;
          activeMode = previousMode;
        }
        throw cause;
      }
      const commitIsLive = (
        !disposed
        && committed === published
        && candidate.parentNode === options.container
      );
      if (!commitIsLive) {
        if (committed === published) {
          committed = null;
          activeMode = null;
        }
        if (previous !== null) disposePlaygroundMount(previous);
        throw new Error('Playground session is disposed.');
      }
      if (previous !== null) disposePlaygroundMount(previous);
      if (
        disposed
        || committed !== published
        || candidate.parentNode !== options.container
      ) {
        if (committed === published) {
          committed = null;
          activeMode = null;
        }
        throw new Error('Playground session is disposed.');
      }
      currentSnapshot = snapshot;
      return Object.freeze({ ok: true as const, mode, snapshot });
    } catch {
      if (candidateHandle !== null) {
        disposePlaygroundMount({ container: candidate, handle: candidateHandle });
      } else {
        candidate.remove();
      }
      if (disposed) throw new Error('Playground session is disposed.');
      if (!publishFailureDiagnostic) {
        throw new Error(`Playground renderer adapter "${mode}" could not adopt the shared snapshot.`);
      }

      const failureBase = currentSnapshot;
      const transition = withPlaygroundFailureDiagnostic(
        failureBase,
        createPlaygroundRendererMountDiagnostic({
          adapter: mode,
          workflowPath: failureBase.scene.workflowPath,
        }),
      );
      currentSnapshot = transition.snapshot;
      return Object.freeze({
        ok: false as const,
        mode,
        activeMode,
        snapshot: transition.snapshot,
        diagnostic: transition.diagnostic,
      });
    }
  };

  const activate = (
    mode: PlaygroundRendererMode,
  ): Promise<PlaygroundActivationResult<TStep>> => {
    const transaction = activationTail.then(() => activateTransaction(mode));
    activationTail = transaction.then(
      () => undefined,
      () => undefined,
    );
    return transaction;
  };
  const updateSharedSnapshot = (
    snapshot: PlaygroundResolvedSnapshot<TStep>,
  ): Promise<PlaygroundResolvedSnapshot<TStep>> => {
    validatePlaygroundSnapshot(snapshot);
    const transaction = activationTail.then(async () => {
      if (disposed) throw new Error('Playground session is disposed.');
      validatePlaygroundSnapshot(snapshot);
      const mode = activeMode;
      if (mode === null) {
        currentSnapshot = snapshot;
        return snapshot;
      }
      const result = await activateTransaction(mode, snapshot, false);
      if (!result.ok) {
        throw new Error(`Playground renderer adapter "${mode}" could not adopt the shared snapshot.`);
      }
      return result.snapshot;
    });
    activationTail = transaction.then(
      () => undefined,
      () => undefined,
    );
    return transaction;
  };


  const dispose = (): void => {
    if (disposed) return;
    disposed = true;
    const mounted = committed;
    committed = null;
    activeMode = null;
    if (mounted !== null) disposePlaygroundMount(mounted);
  };

  return Object.freeze({
    getSnapshot: () => currentSnapshot,
    getActiveMode: () => activeMode,
    activate,
    updateSharedSnapshot,
    dispose,
  });
};


const PLAYGROUND_RENDERER_MODES = Object.freeze([
  'vue',
  'react',
  'vanilla',
] as const);

const MAX_PLAYGROUND_PARITY_CSS_PIXELS = 1_000_000;

const parityOwnDataValue = (
  owner: object,
  key: PropertyKey,
  label: string,
): unknown => {
  const descriptor = Object.getOwnPropertyDescriptor(owner, key);
  if (descriptor === undefined || !('value' in descriptor)) {
    throw new TypeError(`${label} must be an own data property.`);
  }
  return descriptor.value;
};

interface AdmittedParityDimensions {
  readonly width: number;
  readonly height: number;
  readonly aggregateWidth: number;
}

const admitParityDimensions = (
  value: unknown,
  modeCount: number,
): AdmittedParityDimensions => {
  if (value === null || typeof value !== 'object' || !Object.isFrozen(value)) {
    throw new TypeError('Playground parity dimensions must be immutable.');
  }
  const width = parityOwnDataValue(value, 'width', 'Playground parity dimensions.width');
  const height = parityOwnDataValue(value, 'height', 'Playground parity dimensions.height');
  if (
    typeof width !== 'number'
    || !Number.isSafeInteger(width)
    || width <= 0
    || typeof height !== 'number'
    || !Number.isSafeInteger(height)
    || height <= 0
  ) {
    throw new TypeError('Playground parity dimensions must be finite positive integers.');
  }
  const aggregateWidth = width * modeCount;
  if (
    aggregateWidth > MAX_PLAYGROUND_PARITY_CSS_PIXELS
    || height > MAX_PLAYGROUND_PARITY_CSS_PIXELS
  ) {
    throw new RangeError('Playground parity dimensions exceed the fixed CSS size limit.');
  }
  return Object.freeze({ width, height, aggregateWidth });
};

const admitParityEnvironment = (
  value: unknown,
): PlaygroundParityVisualEnvironment => {
  if (value === null || typeof value !== 'object' || !Object.isFrozen(value)) {
    throw new TypeError('Playground parity visual environment must be immutable.');
  }
  const admitted = {
    colorScheme: parityOwnDataValue(
      value,
      'colorScheme',
      'Playground parity environment.colorScheme',
    ),
    reducedMotion: parityOwnDataValue(
      value,
      'reducedMotion',
      'Playground parity environment.reducedMotion',
    ),
    deviceScaleFactor: parityOwnDataValue(
      value,
      'deviceScaleFactor',
      'Playground parity environment.deviceScaleFactor',
    ),
    locale: parityOwnDataValue(value, 'locale', 'Playground parity environment.locale'),
    timeZone: parityOwnDataValue(value, 'timeZone', 'Playground parity environment.timeZone'),
    fontFamily: parityOwnDataValue(
      value,
      'fontFamily',
      'Playground parity environment.fontFamily',
    ),
    clock: parityOwnDataValue(value, 'clock', 'Playground parity environment.clock'),
    animations: parityOwnDataValue(
      value,
      'animations',
      'Playground parity environment.animations',
    ),
  };
  if (
    (admitted.colorScheme !== 'light' && admitted.colorScheme !== 'dark')
    || typeof admitted.reducedMotion !== 'boolean'
    || typeof admitted.deviceScaleFactor !== 'number'
    || !Number.isFinite(admitted.deviceScaleFactor)
    || admitted.deviceScaleFactor <= 0
    || typeof admitted.locale !== 'string'
    || admitted.locale.length === 0
    || typeof admitted.timeZone !== 'string'
    || admitted.timeZone.length === 0
    || typeof admitted.fontFamily !== 'string'
    || admitted.fontFamily.length === 0
    || typeof admitted.clock !== 'string'
    || admitted.clock.length === 0
    || admitted.animations !== 'disabled'
  ) {
    throw new TypeError('Playground parity visual environment is invalid.');
  }
  return Object.freeze(admitted) as PlaygroundParityVisualEnvironment;
};

const admitParityModes = (value: unknown): PlaygroundParityModes => {
  if (!Array.isArray(value) || Object.getPrototypeOf(value) !== Array.prototype) {
    throw new TypeError('Playground parity modes must be an ordinary array.');
  }
  const length = parityOwnDataValue(value, 'length', 'Playground parity modes.length');
  if (length !== 2 && length !== 3) {
    throw new TypeError('Playground parity requires exactly two or three renderer modes.');
  }
  const admitted: PlaygroundRendererMode[] = [];
  for (let index = 0; index < length; index += 1) {
    const mode = parityOwnDataValue(value, String(index), `Playground parity modes[${index}]`);
    if (
      typeof mode !== 'string'
      || !PLAYGROUND_RENDERER_MODES.includes(mode as PlaygroundRendererMode)
      || admitted.includes(mode as PlaygroundRendererMode)
    ) {
      throw new TypeError('Playground parity modes must be distinct registered renderer modes.');
    }
    admitted.push(mode as PlaygroundRendererMode);
  }
  return Object.freeze(admitted) as PlaygroundParityModes;
};

interface AdmittedParityAdapter<TStep extends WorkflowStep> {
  readonly adapter: PlaygroundParityRendererAdapter<TStep>;
  readonly mount: PlaygroundParityRendererAdapter<TStep>['mount'];
}

const admitParityAdapters = <TStep extends WorkflowStep>(
  value: unknown,
  modes: PlaygroundParityModes,
): Readonly<Record<PlaygroundRendererMode, AdmittedParityAdapter<TStep>>> => {
  if (value === null || typeof value !== 'object') {
    throw new TypeError('Playground parity adapters must be an object.');
  }
  const admitted: Partial<
    Record<PlaygroundRendererMode, AdmittedParityAdapter<TStep>>
  > = {};
  for (const mode of modes) {
    const adapter = parityOwnDataValue(
      value,
      mode,
      `Playground parity adapters.${mode}`,
    );
    if (adapter === null || typeof adapter !== 'object') {
      throw new TypeError(`Playground parity renderer adapter "${mode}" is not registered correctly.`);
    }
    const registeredMode = parityOwnDataValue(
      adapter,
      'mode',
      `Playground parity adapter "${mode}".mode`,
    );
    const mount = parityOwnDataValue(
      adapter,
      'mount',
      `Playground parity adapter "${mode}".mount`,
    );
    if (registeredMode !== mode || typeof mount !== 'function') {
      throw new TypeError(`Playground parity renderer adapter "${mode}" is not registered correctly.`);
    }
    admitted[mode] = Object.freeze({
      adapter: adapter as PlaygroundParityRendererAdapter<TStep>,
      mount: mount as PlaygroundParityRendererAdapter<TStep>['mount'],
    });
  }
  return Object.freeze(admitted) as Readonly<
    Record<PlaygroundRendererMode, AdmittedParityAdapter<TStep>>
  >;
};

const createParityShell = (
  document: Document,
  modes: PlaygroundParityModes,
  dimensions: AdmittedParityDimensions,
  environment: PlaygroundParityVisualEnvironment,
): Readonly<{
  readonly shell: HTMLElement;
  readonly paneContainers: readonly HTMLElement[];
}> => {
  const shell = document.createElement('div');
  shell.dataset.playgroundParity = 'true';
  shell.dataset.colorScheme = environment.colorScheme;
  shell.dataset.reducedMotion = String(environment.reducedMotion);
  shell.dataset.deviceScaleFactor = String(environment.deviceScaleFactor);
  shell.dataset.locale = environment.locale;
  shell.dataset.timeZone = environment.timeZone;
  shell.dataset.clock = environment.clock;
  shell.dataset.animations = environment.animations;
  shell.lang = environment.locale;
  shell.setAttribute('role', 'group');
  shell.setAttribute('aria-label', 'Renderer parity comparison');
  shell.style.display = 'flex';
  shell.style.alignItems = 'stretch';
  shell.style.width = `${dimensions.aggregateWidth}px`;
  shell.style.height = `${dimensions.height}px`;
  shell.style.colorScheme = environment.colorScheme;
  shell.style.fontFamily = environment.fontFamily;
  shell.style.overflow = 'hidden';

  const paneContainers: HTMLElement[] = [];
  for (const mode of modes) {
    const pane = document.createElement('section');
    pane.dataset.playgroundParityPane = mode;
    pane.setAttribute('aria-label', `${mode} renderer`);
    pane.style.boxSizing = 'border-box';
    pane.style.flex = `0 0 ${dimensions.width}px`;
    pane.style.width = `${dimensions.width}px`;
    pane.style.height = `${dimensions.height}px`;
    pane.style.minWidth = '0';
    pane.style.minHeight = '0';
    pane.style.overflow = 'hidden';
    shell.append(pane);
    paneContainers.push(pane);
  }
  return Object.freeze({ shell, paneContainers: Object.freeze(paneContainers) });
};

export const createPlaygroundParitySession = <
  TStep extends WorkflowStep = WorkflowStep,
>(
  options: CreatePlaygroundParitySessionOptions<TStep>,
): PlaygroundParitySession<TStep> => {
  if (options === null || typeof options !== 'object') {
    throw new TypeError('Playground parity session options must be an object.');
  }
  const containerValue = parityOwnDataValue(options, 'container', 'Playground parity container');
  const initialSnapshotValue = parityOwnDataValue(
    options,
    'snapshot',
    'Playground parity snapshot',
  );
  const modes = admitParityModes(
    parityOwnDataValue(options, 'modes', 'Playground parity modes'),
  );
  const dimensionsValue = parityOwnDataValue(
    options,
    'dimensions',
    'Playground parity dimensions',
  );
  const environmentValue = parityOwnDataValue(
    options,
    'environment',
    'Playground parity environment',
  );
  const adaptersValue = parityOwnDataValue(
    options,
    'adapters',
    'Playground parity adapters',
  );
  if (
    containerValue === null
    || typeof containerValue !== 'object'
    || !('ownerDocument' in containerValue)
  ) {
    throw new TypeError('Playground parity container must be an Element.');
  }
  const container = containerValue as Element;
  const initialSnapshot = initialSnapshotValue as PlaygroundResolvedSnapshot<TStep>;
  const dimensions = dimensionsValue as PlaygroundParityDimensions;
  const environment = environmentValue as PlaygroundParityVisualEnvironment;
  validatePlaygroundSnapshot(initialSnapshot);
  const admittedDimensions = admitParityDimensions(dimensionsValue, modes.length);
  const admittedEnvironment = admitParityEnvironment(environmentValue);
  const adapters = admitParityAdapters<TStep>(adaptersValue, modes);

  type ParityGenerationStatus = 'preparing' | 'committed' | 'inactive';
  interface ParityGeneration {
    status: ParityGenerationStatus;
  }
  type ParityCommit = Readonly<{
    readonly shell: HTMLElement;
    readonly handles: readonly PlaygroundRendererMountHandle[];
    readonly view: PlaygroundParityViewModel<TStep>;
    readonly generation: ParityGeneration;
  }>;

  let currentSnapshot = initialSnapshot;
  let committed: ParityCommit | null = null;
  let disposed = false;
  let transitionTail: Promise<void> = Promise.resolve();

  const disposeCommit = (commit: Pick<ParityCommit, 'shell' | 'handles'>): void => {
    for (const handle of commit.handles) {
      try {
        handle.dispose();
      } catch {
        // A renderer cannot expose its private disposal failure through the parity boundary.
      }
    }
    commit.shell.remove();
  };

  let updateSharedSnapshot: (
    snapshot: PlaygroundResolvedSnapshot<TStep>,
  ) => Promise<PlaygroundParityTransitionResult<TStep>>;

  const transition = async (
    snapshot: PlaygroundResolvedSnapshot<TStep>,
  ): Promise<PlaygroundParityTransitionResult<TStep>> => {
    if (disposed) throw new Error('Playground parity session is disposed.');
    const generation: ParityGeneration = { status: 'preparing' };
    const candidate = createParityShell(
      container.ownerDocument,
      modes,
      admittedDimensions,
      admittedEnvironment,
    );
    const handles: PlaygroundRendererMountHandle[] = [];

      const generationUpdate = (
        next: PlaygroundResolvedSnapshot<TStep>,
      ): Promise<PlaygroundParityTransitionResult<TStep>> => {
        validatePlaygroundSnapshot(next);
        if (
          generation.status !== 'committed'
          || committed?.generation !== generation
        ) {
          return Promise.reject(new Error('Playground parity pane is not active.'));
        }
        return enqueue(() => next, generation);
      };
    for (let index = 0; index < modes.length; index += 1) {
      const mode = modes[index]!;
      const admittedAdapter = adapters[mode];
      const input: PlaygroundParityPaneMountInput<TStep> = Object.freeze({
        mode,
        container: candidate.paneContainers[index]!,
        state: snapshot.state,
        scene: snapshot.scene,
        dimensions,
        environment,
        updateSharedSnapshot: generationUpdate,
      });
      try {
        const mountedHandle = await admittedAdapter.mount.call(admittedAdapter.adapter, input);
        if (
          mountedHandle === null
          || typeof mountedHandle !== 'object'
          || typeof mountedHandle.dispose !== 'function'
        ) {
          throw new TypeError(
            `Playground parity renderer adapter "${mode}" returned an invalid mount handle.`,
          );
        }
        handles.push(createIdempotentMountHandle(() => mountedHandle.dispose()));
      } catch {
        generation.status = 'inactive';
        disposeCommit({ shell: candidate.shell, handles });
        if (disposed) throw new Error('Playground parity session is disposed.');
        return Object.freeze({
          ok: false as const,
          failedMode: mode,
          view: committed?.view ?? null,
          diagnostic: createPlaygroundRendererMountDiagnostic({
            adapter: mode,
            workflowPath: snapshot.scene.workflowPath,
          }),
        });
      }
      if (disposed) {
        generation.status = 'inactive';
        disposeCommit({ shell: candidate.shell, handles });
        throw new Error('Playground parity session is disposed.');
      }
    }

    const panes = Object.freeze(modes.map(mode => Object.freeze({
      mode,
      state: snapshot.state,
      scene: snapshot.scene,
      dimensions,
      environment,
    })));
    const view: PlaygroundParityViewModel<TStep> = Object.freeze({
      snapshot,
      dimensions,
      environment,
      panes,
    });
    const previous = committed;
    try {
      container.replaceChildren(candidate.shell);
    } catch (cause) {
      generation.status = 'inactive';
      disposeCommit({ shell: candidate.shell, handles });
      throw cause;
    }
    if (disposed) {
      generation.status = 'inactive';
      disposeCommit({ shell: candidate.shell, handles });
      throw new Error('Playground parity session is disposed.');
    }

    const published: ParityCommit = Object.freeze({
      shell: candidate.shell,
      handles: Object.freeze(handles),
      view,
      generation,
    });
    if (previous !== null) previous.generation.status = 'inactive';
    generation.status = 'committed';
    committed = published;
    currentSnapshot = snapshot;
    if (previous !== null) disposeCommit(previous);
    if (disposed || committed !== published || candidate.shell.parentNode !== container) {
      generation.status = 'inactive';
      if (committed === published) committed = null;
      disposeCommit(published);
      throw new Error('Playground parity session is disposed.');
    }
    return Object.freeze({ ok: true as const, view });
  };

  const enqueue = (
    resolveSnapshot: () => PlaygroundResolvedSnapshot<TStep>,
    caller?: ParityGeneration,
  ): Promise<PlaygroundParityTransitionResult<TStep>> => {
    if (disposed) return Promise.reject(new Error('Playground parity session is disposed.'));
    const queued = transitionTail.then(() => {
      if (
        disposed
        || (caller !== undefined
          && (caller.status !== 'committed' || committed?.generation !== caller))
      ) {
        throw new Error('Playground parity pane is not active.');
      }
      const snapshot = resolveSnapshot();
      validatePlaygroundSnapshot(snapshot);
      return transition(snapshot);
    });
    transitionTail = queued.then(
      () => undefined,
      () => undefined,
    );
    return queued;
  };

  updateSharedSnapshot = snapshot => {
    validatePlaygroundSnapshot(snapshot);
    return enqueue(() => snapshot);
  };

  const dispose = (): void => {
    if (disposed) return;
    disposed = true;
    const previous = committed;
    committed = null;
    if (previous !== null) previous.generation.status = 'inactive';
    if (previous !== null) disposeCommit(previous);
  };

  return Object.freeze({
    open: () => enqueue(() => currentSnapshot),
    getView: () => committed?.view ?? null,
    updateSharedSnapshot,
    dispose,
  });
};

const compareUnicodeCodePoints = (left: string, right: string): number => {
  const leftPoints = Array.from(left, value => value.codePointAt(0)!);
  const rightPoints = Array.from(right, value => value.codePointAt(0)!);
  const length = Math.min(leftPoints.length, rightPoints.length);
  for (let index = 0; index < length; index += 1) {
    const difference = leftPoints[index]! - rightPoints[index]!;
    if (difference !== 0) return difference;
  }
  return leftPoints.length - rightPoints.length;
};

const parityPathProperty = (path: string, key: string): string =>
  `${path}[${JSON.stringify(key)}]`;

const comparableDataDescriptor = (
  value: object,
  key: PropertyKey,
  path: string,
): PropertyDescriptor => {
  const descriptor = Object.getOwnPropertyDescriptor(value, key);
  if (descriptor === undefined || !('value' in descriptor) || !descriptor.enumerable) {
    throw new TypeError(`Playground parity comparable contains an unsupported property at ${path}.`);
  }
  return descriptor;
};

const MAX_PLAYGROUND_PARITY_DEPTH = 64;
const MAX_PLAYGROUND_PARITY_VALUES = 100_000;
const MAX_PLAYGROUND_PARITY_CANONICAL_BYTES = 2 * 1024 * 1024;

const validateParityComparable: (
  value: unknown,
  path?: string,
) => asserts value is PlaygroundParityComparable = (
  value,
  path = '$',
) => {
  type ValidationWork =
    | Readonly<{ readonly kind: 'enter'; readonly value: unknown; readonly path: string; readonly depth: number }>
    | Readonly<{ readonly kind: 'leave'; readonly value: object }>;
  const pending: ValidationWork[] = [{ kind: 'enter', value, path, depth: 0 }];
  const ancestors = new WeakSet<object>();
  let values = 0;
  let admittedBytes = 0;
  const encoder = new TextEncoder();
  while (pending.length > 0) {
    const work = pending.pop()!;
    if (work.kind === 'leave') {
      ancestors.delete(work.value);
      continue;
    }
    values += 1;
    if (values > MAX_PLAYGROUND_PARITY_VALUES) {
      throw new RangeError('Playground parity comparable exceeds the value limit.');
    }
    if (work.depth > MAX_PLAYGROUND_PARITY_DEPTH) {
      throw new RangeError(`Playground parity comparable exceeds the depth limit at ${work.path}.`);
    }
    const candidate = work.value;
    if (candidate === null || typeof candidate === 'boolean') continue;
    if (typeof candidate === 'string') {
      admittedBytes += encoder.encode(candidate).byteLength;
      if (admittedBytes > MAX_PLAYGROUND_PARITY_CANONICAL_BYTES) {
        throw new RangeError('Playground parity comparable exceeds the byte limit.');
      }
      continue;
    }
    if (typeof candidate === 'number') {
      if (!Number.isFinite(candidate)) {
        throw new TypeError(
          `Playground parity comparable contains a non-finite number at ${work.path}.`,
        );
      }
      continue;
    }
    if (typeof candidate !== 'object') {
      throw new TypeError(
        `Playground parity comparable contains an unsupported value at ${work.path}.`,
      );
    }
    if (ancestors.has(candidate)) {
      throw new TypeError(`Playground parity comparable contains a cycle at ${work.path}.`);
    }
    ancestors.add(candidate);
    pending.push({ kind: 'leave', value: candidate });
    if (Array.isArray(candidate)) {
      if (Object.getPrototypeOf(candidate) !== Array.prototype) {
        throw new TypeError(
          `Playground parity comparable contains an unsupported array at ${work.path}.`,
        );
      }
      const ownKeys = Reflect.ownKeys(candidate);
      const length = parityOwnDataValue(
        candidate,
        'length',
        `Playground parity comparable array length at ${work.path}`,
      );
      if (typeof length !== 'number' || !Number.isSafeInteger(length) || length < 0) {
        throw new TypeError(`Playground parity comparable contains an invalid array at ${work.path}.`);
      }
      if (
        ownKeys.some(key => typeof key === 'symbol')
        || ownKeys.some(key => typeof key === 'string'
          && key !== 'length'
          && !/^(0|[1-9]\d*)$/.test(key))
      ) {
        throw new TypeError(
          `Playground parity comparable contains unsupported array metadata at ${work.path}.`,
        );
      }
      if (ownKeys.length !== length + 1) {
        throw new TypeError(`Playground parity comparable contains a sparse array at ${work.path}.`);
      }
      for (let index = length - 1; index >= 0; index -= 1) {
        const itemPath = `${work.path}[${index}]`;
        const descriptor = comparableDataDescriptor(candidate, String(index), itemPath);
        pending.push({
          kind: 'enter',
          value: descriptor.value,
          path: itemPath,
          depth: work.depth + 1,
        });
      }
      continue;
    }
    const prototype = Object.getPrototypeOf(candidate);
    if (prototype !== Object.prototype && prototype !== null) {
      throw new TypeError(
        `Playground parity comparable contains a class instance at ${work.path}.`,
      );
    }
    const keys = Reflect.ownKeys(candidate);
    for (let index = keys.length - 1; index >= 0; index -= 1) {
      const key = keys[index]!;
      if (typeof key === 'symbol') {
        throw new TypeError(`Playground parity comparable contains a symbol key at ${work.path}.`);
      }
      admittedBytes += encoder.encode(key).byteLength;
      if (admittedBytes > MAX_PLAYGROUND_PARITY_CANONICAL_BYTES) {
        throw new RangeError('Playground parity comparable exceeds the byte limit.');
      }
      const childPath = parityPathProperty(work.path, key);
      const descriptor = comparableDataDescriptor(candidate, key, childPath);
      pending.push({
        kind: 'enter',
        value: descriptor.value,
        path: childPath,
        depth: work.depth + 1,
      });
    }
  }
};

const comparableObjectKeys = (
  value: Readonly<Record<string, PlaygroundParityComparable>>,
): readonly string[] => Object.keys(value).sort(compareUnicodeCodePoints);

const comparableProperty = (
  value: Readonly<Record<string, PlaygroundParityComparable>>,
  key: string,
): PlaygroundParityComparable =>
  Object.getOwnPropertyDescriptor(value, key)!.value as PlaygroundParityComparable;

const canonicalParitySerialization = (root: PlaygroundParityComparable): string => {
  type SerializationWork =
    | Readonly<{ readonly kind: 'value'; readonly value: PlaygroundParityComparable }>
    | Readonly<{ readonly kind: 'token'; readonly value: string }>;
  const pending: SerializationWork[] = [{ kind: 'value', value: root }];
  const output: string[] = [];
  const encoder = new TextEncoder();
  let bytes = 0;
  const append = (value: string): void => {
    bytes += encoder.encode(value).byteLength;
    if (bytes > MAX_PLAYGROUND_PARITY_CANONICAL_BYTES) {
      throw new RangeError('Playground parity canonical serialization exceeds the byte limit.');
    }
    output.push(value);
  };
  while (pending.length > 0) {
    const work = pending.pop()!;
    if (work.kind === 'token') {
      append(work.value);
      continue;
    }
    const value = work.value;
    if (value === null || typeof value === 'boolean' || typeof value === 'number') {
      append(JSON.stringify(value));
      continue;
    }
    if (typeof value === 'string') {
      append(JSON.stringify(value));
      continue;
    }
    if (Array.isArray(value)) {
      pending.push({ kind: 'token', value: ']' });
      for (let index = value.length - 1; index >= 0; index -= 1) {
        pending.push({ kind: 'value', value: value[index]! });
        if (index > 0) pending.push({ kind: 'token', value: ',' });
      }
      pending.push({ kind: 'token', value: '[' });
      continue;
    }
    const record = value as Readonly<Record<string, PlaygroundParityComparable>>;
    const keys = comparableObjectKeys(record);
    pending.push({ kind: 'token', value: '}' });
    for (let index = keys.length - 1; index >= 0; index -= 1) {
      const key = keys[index]!;
      pending.push({ kind: 'value', value: comparableProperty(record, key) });
      pending.push({ kind: 'token', value: ':' });
      pending.push({ kind: 'token', value: JSON.stringify(key) });
      if (index > 0) pending.push({ kind: 'token', value: ',' });
    }
    pending.push({ kind: 'token', value: '{' });
  }
  return output.join('');
};

const parityFingerprint = (serialization: string): string => {
  let hash = 0x811c9dc5;
  for (const byte of new TextEncoder().encode(serialization)) {
    hash ^= byte;
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
};

const MISSING_PARITY_VALUE = Symbol('missing-parity-value');
type ParityDifferenceValue = PlaygroundParityComparable | typeof MISSING_PARITY_VALUE;

interface PlaygroundParityDifference {
  readonly path: string;
  readonly expected: ParityDifferenceValue;
  readonly actual: ParityDifferenceValue;
}

const firstParityDifference = (
  expected: PlaygroundParityComparable,
  actual: PlaygroundParityComparable,
): PlaygroundParityDifference | null => {
  interface DifferenceWork {
    readonly expected: ParityDifferenceValue;
    readonly actual: ParityDifferenceValue;
    readonly path: string;
  }
  const pending: DifferenceWork[] = [{ expected, actual, path: '$' }];
  while (pending.length > 0) {
    const work = pending.pop()!;
    if (work.expected === work.actual) continue;
    if (
      work.expected === MISSING_PARITY_VALUE
      || work.actual === MISSING_PARITY_VALUE
    ) {
      return Object.freeze(work);
    }
    if (Array.isArray(work.expected) && Array.isArray(work.actual)) {
      const sharedLength = Math.min(work.expected.length, work.actual.length);
      if (work.expected.length !== work.actual.length) {
        pending.push({
          path: `${work.path}[${sharedLength}]`,
          expected: sharedLength < work.expected.length
            ? work.expected[sharedLength]!
            : MISSING_PARITY_VALUE,
          actual: sharedLength < work.actual.length
            ? work.actual[sharedLength]!
            : MISSING_PARITY_VALUE,
        });
      }
      for (let index = sharedLength - 1; index >= 0; index -= 1) {
        pending.push({
          expected: work.expected[index]!,
          actual: work.actual[index]!,
          path: `${work.path}[${index}]`,
        });
      }
      continue;
    }
    if (
      work.expected !== null
      && work.actual !== null
      && typeof work.expected === 'object'
      && typeof work.actual === 'object'
      && !Array.isArray(work.expected)
      && !Array.isArray(work.actual)
    ) {
      const expectedRecord = work.expected as Readonly<
        Record<string, PlaygroundParityComparable>
      >;
      const actualRecord = work.actual as Readonly<Record<string, PlaygroundParityComparable>>;
      const keys = [...new Set([
        ...comparableObjectKeys(expectedRecord),
        ...comparableObjectKeys(actualRecord),
      ])].sort(compareUnicodeCodePoints);
      for (let index = keys.length - 1; index >= 0; index -= 1) {
        const key = keys[index]!;
        const expectedHasKey = Object.prototype.hasOwnProperty.call(expectedRecord, key);
        const actualHasKey = Object.prototype.hasOwnProperty.call(actualRecord, key);
        pending.push({
          path: parityPathProperty(work.path, key),
          expected: expectedHasKey
            ? comparableProperty(expectedRecord, key)
            : MISSING_PARITY_VALUE,
          actual: actualHasKey
            ? comparableProperty(actualRecord, key)
            : MISSING_PARITY_VALUE,
        });
      }
      continue;
    }
    return Object.freeze(work);
  }
  return null;
};

const parityDifferenceFingerprint = (value: ParityDifferenceValue): string =>
  parityFingerprint(
    value === MISSING_PARITY_VALUE
      ? 'missing'
      : canonicalParitySerialization(value),
  );

const parityCorpusDataProperty = (
  value: object,
  key: string,
  owner: string,
): unknown => {
  const descriptor = Object.getOwnPropertyDescriptor(value, key);
  if (descriptor === undefined || !('value' in descriptor)) {
    throw new TypeError(`${owner} must provide a data property named "${key}".`);
  }
  return descriptor.value;
};

export const comparePlaygroundParityCorpus = (
  corpus: readonly PlaygroundParityCorpusCase[],
): readonly PlaygroundParityMismatch[] => {
  if (!Array.isArray(corpus) || Object.getPrototypeOf(corpus) !== Array.prototype) {
    throw new TypeError('Playground parity corpus must be an ordinary array.');
  }
  const corpusLength = parityCorpusDataProperty(corpus, 'length', 'Playground parity corpus');
  if (
    typeof corpusLength !== 'number'
    || !Number.isSafeInteger(corpusLength)
    || corpusLength < 0
    || corpusLength > MAX_PLAYGROUND_PARITY_VALUES
  ) {
    throw new RangeError('Playground parity corpus exceeds the fixture limit.');
  }
  const prepared: Array<Readonly<{
    readonly fixtureId: string;
    readonly expected: PlaygroundParityComparable;
    readonly outputs: Readonly<
      Partial<Record<PlaygroundRendererMode, PlaygroundParityComparable>>
    >;
  }>> = [];
  for (let index = 0; index < corpusLength; index += 1) {
    const entry = parityCorpusDataProperty(corpus, String(index), `Corpus entry ${index}`);
    if (entry === null || typeof entry !== 'object' || Array.isArray(entry)) {
      throw new TypeError(`Playground parity corpus entry ${index} must be an object.`);
    }
    const fixtureId = parityCorpusDataProperty(entry, 'fixtureId', `Corpus entry ${index}`);
    const expected = parityCorpusDataProperty(entry, 'expected', `Corpus entry ${index}`);
    const renderers = parityCorpusDataProperty(entry, 'renderers', `Corpus entry ${index}`);
    if (typeof fixtureId !== 'string' || fixtureId.length === 0) {
      throw new TypeError(`Playground parity corpus entry ${index} has an invalid fixture ID.`);
    }
    validateParityComparable(expected, `$fixture[${JSON.stringify(fixtureId)}].expected`);
    if (renderers === null || typeof renderers !== 'object' || Array.isArray(renderers)) {
      throw new TypeError(`Playground parity corpus fixture "${fixtureId}" has invalid renderers.`);
    }
    const rendererKeys = Reflect.ownKeys(renderers);
    if (
      rendererKeys.some(key => typeof key === 'symbol')
      || rendererKeys.some(key => typeof key === 'string'
        && !PLAYGROUND_RENDERER_MODES.includes(key as PlaygroundRendererMode))
    ) {
      throw new TypeError(
        `Playground parity corpus fixture "${fixtureId}" has an unknown renderer.`,
      );
    }
    const outputs: Partial<Record<PlaygroundRendererMode, PlaygroundParityComparable>> = {};
    for (const mode of PLAYGROUND_RENDERER_MODES) {
      if (!Object.prototype.hasOwnProperty.call(renderers, mode)) continue;
      const output = parityCorpusDataProperty(
        renderers,
        mode,
        `Corpus fixture "${fixtureId}" renderers`,
      );
      validateParityComparable(
        output,
        `$fixture[${JSON.stringify(fixtureId)}].renderers[${JSON.stringify(mode)}]`,
      );
      outputs[mode] = output;
    }
    prepared.push(Object.freeze({ fixtureId, expected, outputs: Object.freeze(outputs) }));
  }

  const fixtureIds = new Set<string>();
  for (const entry of prepared) {
    if (fixtureIds.has(entry.fixtureId)) {
      throw new TypeError(`Duplicate playground parity fixture ID "${entry.fixtureId}".`);
    }
    fixtureIds.add(entry.fixtureId);
  }

  const mismatches: PlaygroundParityMismatch[] = [];
  for (const entry of [...prepared].sort((left, right) =>
    compareUnicodeCodePoints(left.fixtureId, right.fixtureId))) {
    for (const mode of PLAYGROUND_RENDERER_MODES) {
      const actual = entry.outputs[mode];
      if (actual === undefined) continue;
      const difference = firstParityDifference(entry.expected, actual);
      if (difference === null) continue;
      mismatches.push(Object.freeze({
        id: `playground-parity-mismatch:${JSON.stringify([
          entry.fixtureId,
          mode,
          difference.path,
        ])}`,
        fixtureId: entry.fixtureId,
        renderer: mode,
        path: difference.path,
        expectedFingerprint: parityDifferenceFingerprint(difference.expected),
        actualFingerprint: parityDifferenceFingerprint(difference.actual),
      }));
    }
  }
  return Object.freeze(mismatches);
};
