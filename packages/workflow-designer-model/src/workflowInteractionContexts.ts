import type {
  WorkflowDefinition,
  WorkflowPath,
  WorkflowRoutingDiagnostic,
  WorkflowRoutingRoute,
  WorkflowStep,
} from './workflowDefinition.js';
import type { WorkflowInteractionKind } from './workflowInteractions.js';

interface WorkflowInteractionContextBase<
  TKind extends WorkflowInteractionKind,
  TWorkflow extends WorkflowDefinition,
> {
  readonly kind: TKind;
  readonly workflowPath: WorkflowPath;
  readonly sourceWorkflow: TWorkflow;
}

/** The exact context delivered when a workflow designer becomes ready. */
export interface WorkflowReadyInteractionContext<
  TWorkflow extends WorkflowDefinition = WorkflowDefinition,
> extends WorkflowInteractionContextBase<'ready', TWorkflow> {}

/** The exact context delivered for a single node activation. */
export interface WorkflowNodeClickInteractionContext<
  TStep extends WorkflowStep = WorkflowStep,
  TWorkflow extends WorkflowDefinition<TStep> = WorkflowDefinition<TStep>,
  TNativeEvent extends object = object,
> extends WorkflowInteractionContextBase<'nodeClick', TWorkflow> {
  readonly sourceStep: TStep;
  readonly nativeEvent?: TNativeEvent;
}

/** The exact context delivered for a double node activation. */
export interface WorkflowNodeDoubleClickInteractionContext<
  TStep extends WorkflowStep = WorkflowStep,
  TWorkflow extends WorkflowDefinition<TStep> = WorkflowDefinition<TStep>,
  TNativeEvent extends object = object,
> extends WorkflowInteractionContextBase<'nodeDoubleClick', TWorkflow> {
  readonly sourceStep: TStep;
  readonly nativeEvent?: TNativeEvent;
}

/** The exact context delivered after a node drag changes presentation state. */
export interface WorkflowNodeDragInteractionContext<
  TStep extends WorkflowStep = WorkflowStep,
  TWorkflow extends WorkflowDefinition<TStep> = WorkflowDefinition<TStep>,
  TDesignState extends object = object,
  TNativeEvent extends object = object,
> extends WorkflowInteractionContextBase<'nodeDrag', TWorkflow> {
  readonly sourceStep: TStep;
  readonly designState: TDesignState;
  readonly nativeEvent?: TNativeEvent;
}

/** The exact context delivered after a node resize changes presentation state. */
export interface WorkflowNodeResizeInteractionContext<
  TStep extends WorkflowStep = WorkflowStep,
  TWorkflow extends WorkflowDefinition<TStep> = WorkflowDefinition<TStep>,
  TDesignState extends object = object,
  TNativeEvent extends object = object,
> extends WorkflowInteractionContextBase<'nodeResize', TWorkflow> {
  readonly sourceStep: TStep;
  readonly designState: TDesignState;
  readonly nativeEvent?: TNativeEvent;
}

/** The exact context delivered for an edge activation. */
export interface WorkflowEdgeClickInteractionContext<
  TStep extends WorkflowStep = WorkflowStep,
  TWorkflow extends WorkflowDefinition<TStep> = WorkflowDefinition<TStep>,
  TRoute extends WorkflowRoutingRoute<TStep> = WorkflowRoutingRoute<TStep>,
  TNativeEvent extends object = object,
> extends WorkflowInteractionContextBase<'edgeClick', TWorkflow> {
  readonly sourceRoute: TRoute;
  readonly nativeEvent?: TNativeEvent;
}

/** The exact context delivered for a presentation-design change. */
export interface WorkflowDesignChangeInteractionContext<
  TWorkflow extends WorkflowDefinition = WorkflowDefinition,
  TDesignState extends object = object,
> extends WorkflowInteractionContextBase<'designChange', TWorkflow> {
  readonly designState: TDesignState;
}

/** The exact context delivered for a routing diagnostic. */
export interface WorkflowDiagnosticInteractionContext<
  TWorkflow extends WorkflowDefinition = WorkflowDefinition,
  TDiagnostic extends WorkflowRoutingDiagnostic = WorkflowRoutingDiagnostic,
> extends WorkflowInteractionContextBase<'diagnostic', TWorkflow> {
  readonly diagnostic: TDiagnostic;
}

/** The exact context delivered for a host-observed error. */
export interface WorkflowErrorInteractionContext<
  TWorkflow extends WorkflowDefinition = WorkflowDefinition,
  TError extends Error = Error,
> extends WorkflowInteractionContextBase<'error', TWorkflow> {
  readonly error: TError;
}

/** Correlates every interaction kind with its exact readonly context shape. */
export interface WorkflowInteractionContextMap<
  TStep extends WorkflowStep = WorkflowStep,
  TWorkflow extends WorkflowDefinition<TStep> = WorkflowDefinition<TStep>,
  TRoute extends WorkflowRoutingRoute<TStep> = WorkflowRoutingRoute<TStep>,
  TDesignState extends object = object,
  TDiagnostic extends WorkflowRoutingDiagnostic = WorkflowRoutingDiagnostic,
  TError extends Error = Error,
  TNativeEvent extends object = object,
> {
  readonly ready: WorkflowReadyInteractionContext<TWorkflow>;
  readonly nodeClick: WorkflowNodeClickInteractionContext<TStep, TWorkflow, TNativeEvent>;
  readonly nodeDoubleClick: WorkflowNodeDoubleClickInteractionContext<
    TStep,
    TWorkflow,
    TNativeEvent
  >;
  readonly nodeDrag: WorkflowNodeDragInteractionContext<
    TStep,
    TWorkflow,
    TDesignState,
    TNativeEvent
  >;
  readonly nodeResize: WorkflowNodeResizeInteractionContext<
    TStep,
    TWorkflow,
    TDesignState,
    TNativeEvent
  >;
  readonly edgeClick: WorkflowEdgeClickInteractionContext<
    TStep,
    TWorkflow,
    TRoute,
    TNativeEvent
  >;
  readonly designChange: WorkflowDesignChangeInteractionContext<TWorkflow, TDesignState>;
  readonly diagnostic: WorkflowDiagnosticInteractionContext<TWorkflow, TDiagnostic>;
  readonly error: WorkflowErrorInteractionContext<TWorkflow, TError>;
}

/** A descriptor-safe callback-context validation failure. */
export class WorkflowInteractionContextError extends TypeError {
  readonly kind: WorkflowInteractionKind;
  readonly path: string;
  override readonly cause: unknown;

  constructor(
    kind: WorkflowInteractionKind,
    path: string,
    message: string,
    cause?: unknown,
  ) {
    super(`Workflow interaction context "${kind}" ${path} ${message}`, { cause });
    this.name = 'WorkflowInteractionContextError';
    this.kind = kind;
    this.path = path;
    this.cause = cause;
  }
}

type KnownContextField =
  | 'sourceStep'
  | 'sourceRoute'
  | 'designState'
  | 'diagnostic'
  | 'error'
  | 'nativeEvent';

type ContextRecord = Record<PropertyKey, unknown>;
type InspectedField = Readonly<
  | { readonly present: false }
  | { readonly present: true; readonly value: unknown }
>;

const MAX_WORKFLOW_PATH_DEPTH = 128;
const KNOWN_CONTEXT_FIELDS: readonly KnownContextField[] = Object.freeze([
  'sourceStep',
  'sourceRoute',
  'designState',
  'diagnostic',
  'error',
  'nativeEvent',
]);

const contextError = (
  kind: WorkflowInteractionKind,
  path: string,
  message: string,
  cause?: unknown,
): WorkflowInteractionContextError =>
  new WorkflowInteractionContextError(kind, path, message, cause);

const isReference = (value: unknown): value is object =>
  (typeof value === 'object' && value !== null) || typeof value === 'function';

function assertSupportedKind(
  kind: unknown,
): asserts kind is WorkflowInteractionKind {
  switch (kind) {
    case 'ready':
    case 'nodeClick':
    case 'nodeDoubleClick':
    case 'nodeDrag':
    case 'nodeResize':
    case 'edgeClick':
    case 'designChange':
    case 'diagnostic':
    case 'error':
      return;
    default:
      throw new TypeError('Workflow interaction context kind is not supported.');
  }
}

const inspectOwnDataField = (
  kind: WorkflowInteractionKind,
  source: object,
  field: PropertyKey,
  path: string,
): InspectedField => {
  let descriptor: PropertyDescriptor | undefined;
  try {
    descriptor = Object.getOwnPropertyDescriptor(source, field);
  } catch (cause) {
    throw contextError(kind, path, 'could not be inspected.', cause);
  }

  if (descriptor === undefined) return { present: false };
  if (!('value' in descriptor)) {
    throw contextError(kind, path, 'must be an own data property.');
  }
  return { present: true, value: descriptor.value };
};

const readRequiredField = (
  kind: WorkflowInteractionKind,
  input: object,
  field: PropertyKey,
  path: string,
): unknown => {
  const inspected = inspectOwnDataField(kind, input, field, path);
  if (!inspected.present) {
    throw contextError(kind, path, 'must be an own data property.');
  }
  return inspected.value;
};

const readRequiredReference = (
  kind: WorkflowInteractionKind,
  input: object,
  field: PropertyKey,
  path: string,
): object => {
  const value = readRequiredField(kind, input, field, path);
  if (!isReference(value)) {
    throw contextError(kind, path, 'must be an object reference.');
  }
  return value;
};

const copyWorkflowPath = (
  kind: WorkflowInteractionKind,
  input: object,
): WorkflowPath => {
  const pathValue = readRequiredField(kind, input, 'workflowPath', '$.workflowPath');
  if (!Array.isArray(pathValue)) {
    throw contextError(kind, '$.workflowPath', 'must be an array.');
  }

  const lengthField = inspectOwnDataField(
    kind,
    pathValue,
    'length',
    '$.workflowPath.length',
  );
  if (
    !lengthField.present
    || typeof lengthField.value !== 'number'
    || !Number.isInteger(lengthField.value)
    || lengthField.value < 1
    || lengthField.value > MAX_WORKFLOW_PATH_DEPTH
  ) {
    throw contextError(
      kind,
      '$.workflowPath',
      `must contain between 1 and ${MAX_WORKFLOW_PATH_DEPTH} segments.`,
    );
  }

  const copy = new Array<string>(lengthField.value);
  for (let index = 0; index < lengthField.value; index += 1) {
    const segmentPath = `$.workflowPath[${index}]`;
    const segmentField = inspectOwnDataField(kind, pathValue, String(index), segmentPath);
    if (
      !segmentField.present
      || typeof segmentField.value !== 'string'
      || segmentField.value.trim().length === 0
    ) {
      throw contextError(kind, segmentPath, 'must be a non-blank own string value.');
    }
    copy[index] = segmentField.value;
  }
  return Object.freeze(copy);
};

const allowsKnownField = (
  kind: WorkflowInteractionKind,
  field: KnownContextField,
): boolean => {
  switch (kind) {
    case 'ready':
      return false;
    case 'nodeClick':
    case 'nodeDoubleClick':
      return field === 'sourceStep' || field === 'nativeEvent';
    case 'nodeDrag':
    case 'nodeResize':
      return field === 'sourceStep' || field === 'designState' || field === 'nativeEvent';
    case 'edgeClick':
      return field === 'sourceRoute' || field === 'nativeEvent';
    case 'designChange':
      return field === 'designState';
    case 'diagnostic':
      return field === 'diagnostic';
    case 'error':
      return field === 'error';
  }
};

const rejectIrrelevantKnownFields = (
  kind: WorkflowInteractionKind,
  input: object,
): void => {
  for (const field of KNOWN_CONTEXT_FIELDS) {
    if (allowsKnownField(kind, field)) continue;
    const path = `$.${field}`;
    if (inspectOwnDataField(kind, input, field, path).present) {
      throw contextError(kind, path, 'is not valid for this interaction kind.');
    }
  }
};

const readOptionalNativeEvent = (
  kind:
    | 'nodeClick'
    | 'nodeDoubleClick'
    | 'nodeDrag'
    | 'nodeResize'
    | 'edgeClick',
  input: object,
): object | undefined => {
  const inspected = inspectOwnDataField(kind, input, 'nativeEvent', '$.nativeEvent');
  if (!inspected.present || inspected.value === undefined) return undefined;
  if (!isReference(inspected.value)) {
    throw contextError(kind, '$.nativeEvent', 'must be an object reference.');
  }
  return inspected.value;
};

const defineContextField = (
  context: ContextRecord,
  field: PropertyKey,
  value: unknown,
): void => {
  Object.defineProperty(context, field, {
    configurable: false,
    enumerable: true,
    value,
    writable: false,
  });
};

const beginContext = (
  kind: WorkflowInteractionKind,
  workflowPath: WorkflowPath,
  sourceWorkflow: object,
): ContextRecord => {
  const context = Object.create(null) as ContextRecord;
  defineContextField(context, 'kind', kind);
  defineContextField(context, 'workflowPath', workflowPath);
  defineContextField(context, 'sourceWorkflow', sourceWorkflow);
  return context;
};

export function createWorkflowInteractionContext<
  TWorkflow extends WorkflowDefinition,
>(
  kind: 'ready',
  input: Readonly<{
    readonly workflowPath: WorkflowPath;
    readonly sourceWorkflow: TWorkflow;
  }>,
): WorkflowReadyInteractionContext<TWorkflow>;
export function createWorkflowInteractionContext<
  TStep extends WorkflowStep,
  TWorkflow extends WorkflowDefinition<TStep>,
  TNativeEvent extends object = object,
>(
  kind: 'nodeClick',
  input: Readonly<{
    readonly workflowPath: WorkflowPath;
    readonly sourceWorkflow: TWorkflow;
    readonly sourceStep: TStep;
    readonly nativeEvent?: TNativeEvent;
  }>,
): WorkflowNodeClickInteractionContext<TStep, TWorkflow, TNativeEvent>;
export function createWorkflowInteractionContext<
  TStep extends WorkflowStep,
  TWorkflow extends WorkflowDefinition<TStep>,
  TNativeEvent extends object = object,
>(
  kind: 'nodeDoubleClick',
  input: Readonly<{
    readonly workflowPath: WorkflowPath;
    readonly sourceWorkflow: TWorkflow;
    readonly sourceStep: TStep;
    readonly nativeEvent?: TNativeEvent;
  }>,
): WorkflowNodeDoubleClickInteractionContext<TStep, TWorkflow, TNativeEvent>;
export function createWorkflowInteractionContext<
  TStep extends WorkflowStep,
  TWorkflow extends WorkflowDefinition<TStep>,
  TDesignState extends object,
  TNativeEvent extends object = object,
>(
  kind: 'nodeDrag',
  input: Readonly<{
    readonly workflowPath: WorkflowPath;
    readonly sourceWorkflow: TWorkflow;
    readonly sourceStep: TStep;
    readonly designState: TDesignState;
    readonly nativeEvent?: TNativeEvent;
  }>,
): WorkflowNodeDragInteractionContext<TStep, TWorkflow, TDesignState, TNativeEvent>;
export function createWorkflowInteractionContext<
  TStep extends WorkflowStep,
  TWorkflow extends WorkflowDefinition<TStep>,
  TDesignState extends object,
  TNativeEvent extends object = object,
>(
  kind: 'nodeResize',
  input: Readonly<{
    readonly workflowPath: WorkflowPath;
    readonly sourceWorkflow: TWorkflow;
    readonly sourceStep: TStep;
    readonly designState: TDesignState;
    readonly nativeEvent?: TNativeEvent;
  }>,
): WorkflowNodeResizeInteractionContext<TStep, TWorkflow, TDesignState, TNativeEvent>;
export function createWorkflowInteractionContext<
  TStep extends WorkflowStep,
  TWorkflow extends WorkflowDefinition<TStep>,
  TRoute extends WorkflowRoutingRoute<TStep>,
  TNativeEvent extends object = object,
>(
  kind: 'edgeClick',
  input: Readonly<{
    readonly workflowPath: WorkflowPath;
    readonly sourceWorkflow: TWorkflow;
    readonly sourceRoute: TRoute;
    readonly nativeEvent?: TNativeEvent;
  }>,
): WorkflowEdgeClickInteractionContext<TStep, TWorkflow, TRoute, TNativeEvent>;
export function createWorkflowInteractionContext<
  TWorkflow extends WorkflowDefinition,
  TDesignState extends object,
>(
  kind: 'designChange',
  input: Readonly<{
    readonly workflowPath: WorkflowPath;
    readonly sourceWorkflow: TWorkflow;
    readonly designState: TDesignState;
  }>,
): WorkflowDesignChangeInteractionContext<TWorkflow, TDesignState>;
export function createWorkflowInteractionContext<
  TWorkflow extends WorkflowDefinition,
  TDiagnostic extends WorkflowRoutingDiagnostic,
>(
  kind: 'diagnostic',
  input: Readonly<{
    readonly workflowPath: WorkflowPath;
    readonly sourceWorkflow: TWorkflow;
    readonly diagnostic: TDiagnostic;
  }>,
): WorkflowDiagnosticInteractionContext<TWorkflow, TDiagnostic>;
export function createWorkflowInteractionContext<
  TWorkflow extends WorkflowDefinition,
  TError extends Error,
>(
  kind: 'error',
  input: Readonly<{
    readonly workflowPath: WorkflowPath;
    readonly sourceWorkflow: TWorkflow;
    readonly error: TError;
  }>,
): WorkflowErrorInteractionContext<TWorkflow, TError>;
export function createWorkflowInteractionContext(
  kind: WorkflowInteractionKind,
  input: object,
): WorkflowInteractionContextMap[WorkflowInteractionKind] {
  assertSupportedKind(kind);
  if (!isReference(input)) {
    throw contextError(kind, '$', 'must be an object.');
  }

  const workflowPath = copyWorkflowPath(kind, input);
  const sourceWorkflow = readRequiredReference(
    kind,
    input,
    'sourceWorkflow',
    '$.sourceWorkflow',
  );

  switch (kind) {
    case 'ready': {
      rejectIrrelevantKnownFields(kind, input);
      return Object.freeze(beginContext(kind, workflowPath, sourceWorkflow)) as unknown as
        WorkflowReadyInteractionContext;
    }
    case 'nodeClick':
    case 'nodeDoubleClick': {
      const sourceStep = readRequiredReference(kind, input, 'sourceStep', '$.sourceStep');
      const nativeEvent = readOptionalNativeEvent(kind, input);
      rejectIrrelevantKnownFields(kind, input);
      const context = beginContext(kind, workflowPath, sourceWorkflow);
      defineContextField(context, 'sourceStep', sourceStep);
      if (nativeEvent !== undefined) defineContextField(context, 'nativeEvent', nativeEvent);
      return Object.freeze(context) as unknown as
        | WorkflowNodeClickInteractionContext
        | WorkflowNodeDoubleClickInteractionContext;
    }
    case 'nodeDrag':
    case 'nodeResize': {
      const sourceStep = readRequiredReference(kind, input, 'sourceStep', '$.sourceStep');
      const designState = readRequiredReference(kind, input, 'designState', '$.designState');
      const nativeEvent = readOptionalNativeEvent(kind, input);
      rejectIrrelevantKnownFields(kind, input);
      const context = beginContext(kind, workflowPath, sourceWorkflow);
      defineContextField(context, 'sourceStep', sourceStep);
      defineContextField(context, 'designState', designState);
      if (nativeEvent !== undefined) defineContextField(context, 'nativeEvent', nativeEvent);
      return Object.freeze(context) as unknown as
        | WorkflowNodeDragInteractionContext
        | WorkflowNodeResizeInteractionContext;
    }
    case 'edgeClick': {
      const sourceRoute = readRequiredReference(kind, input, 'sourceRoute', '$.sourceRoute');
      const nativeEvent = readOptionalNativeEvent(kind, input);
      rejectIrrelevantKnownFields(kind, input);
      const context = beginContext(kind, workflowPath, sourceWorkflow);
      defineContextField(context, 'sourceRoute', sourceRoute);
      if (nativeEvent !== undefined) defineContextField(context, 'nativeEvent', nativeEvent);
      return Object.freeze(context) as unknown as WorkflowEdgeClickInteractionContext;
    }
    case 'designChange': {
      const designState = readRequiredReference(kind, input, 'designState', '$.designState');
      rejectIrrelevantKnownFields(kind, input);
      const context = beginContext(kind, workflowPath, sourceWorkflow);
      defineContextField(context, 'designState', designState);
      return Object.freeze(context) as unknown as WorkflowDesignChangeInteractionContext;
    }
    case 'diagnostic': {
      const diagnostic = readRequiredReference(kind, input, 'diagnostic', '$.diagnostic');
      rejectIrrelevantKnownFields(kind, input);
      const context = beginContext(kind, workflowPath, sourceWorkflow);
      defineContextField(context, 'diagnostic', diagnostic);
      return Object.freeze(context) as unknown as WorkflowDiagnosticInteractionContext;
    }
    case 'error': {
      const error = readRequiredReference(kind, input, 'error', '$.error');
      rejectIrrelevantKnownFields(kind, input);
      const context = beginContext(kind, workflowPath, sourceWorkflow);
      defineContextField(context, 'error', error);
      return Object.freeze(context) as unknown as WorkflowErrorInteractionContext;
    }
  }
}
