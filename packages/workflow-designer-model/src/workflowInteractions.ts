import type { WorkflowInteractionContextMap } from './workflowInteractionContexts.js';

export const WORKFLOW_INTERACTION_KINDS = Object.freeze([
  'ready',
  'nodeClick',
  'nodeDoubleClick',
  'nodeDrag',
  'nodeResize',
  'edgeClick',
  'designChange',
  'diagnostic',
  'error',
] as const);

export type WorkflowInteractionKind = (typeof WORKFLOW_INTERACTION_KINDS)[number];

export type WorkflowInteractionHandler<TContext = unknown, TValue = unknown> = (
  this: void,
  context: TContext,
) => TValue | PromiseLike<TValue>;

type WorkflowInteractionContextFamily = Readonly<
  Record<WorkflowInteractionKind, unknown>
>;

export type WorkflowInteractionValueMap = Readonly<
  Record<WorkflowInteractionKind, unknown>
>;

export type WorkflowInteractionHandlers<
  TContexts extends WorkflowInteractionContextFamily = WorkflowInteractionContextMap,
  TValues extends WorkflowInteractionValueMap = WorkflowInteractionValueMap,
> = Readonly<{
  [TKind in WorkflowInteractionKind]?: WorkflowInteractionHandler<
    TContexts[TKind],
    TValues[TKind]
  >;
}>;

export type WorkflowInteractionRequest<
  TKind extends WorkflowInteractionKind = WorkflowInteractionKind,
  TContexts extends WorkflowInteractionContextFamily = WorkflowInteractionContextMap,
> = {
  [TCurrentKind in TKind]: Readonly<{
    readonly kind: TCurrentKind;
    readonly context: TContexts[TCurrentKind];
  }>;
}[TKind];

export type WorkflowInteractionDispatchResult<TValue = unknown> =
  | Readonly<{ readonly handled: false }>
  | Readonly<{ readonly handled: true; readonly value: TValue }>;

class WorkflowInteractionRegistrationError extends TypeError {
  override readonly cause: unknown;

  constructor(message: string, cause?: unknown) {
    super(message, { cause });
    this.name = 'WorkflowInteractionRegistrationError';
    this.cause = cause;
  }
}

class WorkflowInteractionDispatchError extends TypeError {
  override readonly cause: unknown;

  constructor(message: string, cause?: unknown) {
    super(message, { cause });
    this.name = 'WorkflowInteractionDispatchError';
    this.cause = cause;
  }
}

export class WorkflowInteractionHandlerError extends Error {
  readonly kind: WorkflowInteractionKind;
  readonly context: unknown;
  override readonly cause: unknown;

  constructor(
    kind: WorkflowInteractionKind,
    context: unknown,
    cause: unknown,
  ) {
    super(`Workflow interaction handler "${kind}" failed.`, { cause });
    this.name = 'WorkflowInteractionHandlerError';
    this.kind = kind;
    this.context = context;
    this.cause = cause;
  }
}

type AnyWorkflowInteractionHandler = (...args: never[]) => unknown;
type ContextCompatibleWorkflowInteractionHandler<TContext> = {
  bivarianceHack(this: void, context: TContext): unknown;
}['bivarianceHack'];
type RuntimeWorkflowInteractionHandlers = Readonly<{
  [TKind in WorkflowInteractionKind]?: ContextCompatibleWorkflowInteractionHandler<
    WorkflowInteractionContextMap[TKind]
  >;
}>;
type ExactHandlerKeys<THandlers> = THandlers & Record<
  Exclude<keyof THandlers, WorkflowInteractionKind>,
  never
>;
type RegisteredHandler<
  THandlers extends RuntimeWorkflowInteractionHandlers,
  TKind extends WorkflowInteractionKind,
> = Extract<THandlers[TKind], AnyWorkflowInteractionHandler>;
type IsAny<TValue> = 0 extends 1 & TValue ? true : false;
type RegisteredHandlerContext<
  THandlers extends RuntimeWorkflowInteractionHandlers,
  TKind extends WorkflowInteractionKind,
> = [RegisteredHandler<THandlers, TKind>] extends [never]
  ? WorkflowInteractionContextMap[TKind]
  : RegisteredHandler<THandlers, TKind> extends (
      context: infer TContext,
    ) => unknown
    ? IsAny<TContext> extends true
      ? WorkflowInteractionContextMap[TKind]
      : TContext extends WorkflowInteractionContextMap[TKind]
        ? TContext
        : WorkflowInteractionContextMap[TKind]
    : WorkflowInteractionContextMap[TKind];
type RegisteredHandlerContextMap<
  THandlers extends RuntimeWorkflowInteractionHandlers,
> = Readonly<{
  [TKind in WorkflowInteractionKind]: RegisteredHandlerContext<THandlers, TKind>;
}>;
type RegisteredHandlerValue<
  THandlers extends RuntimeWorkflowInteractionHandlers,
  TKind extends WorkflowInteractionKind,
> = TKind extends WorkflowInteractionKind
  ? [RegisteredHandler<THandlers, TKind>] extends [never]
    ? never
    : RegisteredHandler<THandlers, TKind> extends (
        context: never,
      ) => infer TValue
      ? Awaited<TValue>
      : never
  : never;

const INTERACTION_KIND_LOOKUP: Readonly<Record<WorkflowInteractionKind, true>> =
  Object.freeze({
    ready: true,
    nodeClick: true,
    nodeDoubleClick: true,
    nodeDrag: true,
    nodeResize: true,
    edgeClick: true,
    designChange: true,
    diagnostic: true,
    error: true,
  });

const UNHANDLED_RESULT: WorkflowInteractionDispatchResult<never> = Object.freeze({
  handled: false,
});

const registrationError = (
  message: string,
  cause?: unknown,
): WorkflowInteractionRegistrationError =>
  new WorkflowInteractionRegistrationError(message, cause);

const dispatchError = (
  message: string,
  cause?: unknown,
): WorkflowInteractionDispatchError =>
  new WorkflowInteractionDispatchError(message, cause);

export const defineWorkflowInteractionHandlers = <
  const THandlers extends RuntimeWorkflowInteractionHandlers,
>(
  handlers: ExactHandlerKeys<THandlers>,
): Readonly<THandlers> => {
  if ((typeof handlers !== 'object' && typeof handlers !== 'function') || handlers === null) {
    throw registrationError('Workflow interaction handlers must be an object.');
  }

  let keys: readonly PropertyKey[];
  try {
    keys = Reflect.ownKeys(handlers);
  } catch (cause) {
    throw registrationError('Workflow interaction handler keys could not be inspected.', cause);
  }

  for (const key of keys) {
    if (
      typeof key !== 'string'
      || INTERACTION_KIND_LOOKUP[key as WorkflowInteractionKind] !== true
    ) {
      throw registrationError(`Unknown workflow interaction handler "${String(key)}".`);
    }
  }

  const registry = Object.create(null) as Record<PropertyKey, unknown>;
  for (const kind of WORKFLOW_INTERACTION_KINDS) {
    if (!keys.includes(kind)) continue;
    let descriptor: PropertyDescriptor | undefined;
    try {
      descriptor = Object.getOwnPropertyDescriptor(handlers, kind);
    } catch (cause) {
      throw registrationError(
        `Workflow interaction handler "${kind}" could not be inspected.`,
        cause,
      );
    }

    if (descriptor === undefined) {
      throw registrationError(
        `Workflow interaction handler "${kind}" disappeared during inspection.`,
      );
    }
    if (!('value' in descriptor)) {
      throw registrationError(
        `Workflow interaction handler "${kind}" must be an own data property.`,
      );
    }
    if (typeof descriptor.value !== 'function') {
      throw registrationError(`Workflow interaction handler "${kind}" must be a function.`);
    }

    Object.defineProperty(registry, kind, {
      configurable: false,
      enumerable: true,
      value: descriptor.value,
      writable: false,
    });
  }

  return Object.freeze(registry) as Readonly<THandlers>;
};

const readRequestField = (
  request: object,
  field: 'kind' | 'context',
): unknown => {
  let descriptor: PropertyDescriptor | undefined;
  try {
    descriptor = Object.getOwnPropertyDescriptor(request, field);
  } catch (cause) {
    throw dispatchError(`Workflow interaction request ${field} could not be inspected.`, cause);
  }

  if (descriptor === undefined || !('value' in descriptor)) {
    throw dispatchError(`Workflow interaction request ${field} must be an own data property.`);
  }
  return descriptor.value;
};

export async function dispatchWorkflowInteraction<
  const THandlers extends RuntimeWorkflowInteractionHandlers,
  TKind extends WorkflowInteractionKind,
>(
  registry: THandlers,
  request: WorkflowInteractionRequest<
    TKind,
    RegisteredHandlerContextMap<THandlers>
  >,
): Promise<
  WorkflowInteractionDispatchResult<RegisteredHandlerValue<THandlers, TKind>>
>;

export async function dispatchWorkflowInteraction(
  registry: RuntimeWorkflowInteractionHandlers,
  request: object,
): Promise<WorkflowInteractionDispatchResult> {
  if ((typeof request !== 'object' && typeof request !== 'function') || request === null) {
    throw dispatchError('Workflow interaction request must be an object.');
  }

  const kindValue = readRequestField(request, 'kind');
  if (
    typeof kindValue !== 'string'
    || INTERACTION_KIND_LOOKUP[kindValue as WorkflowInteractionKind] !== true
  ) {
    throw dispatchError('Workflow interaction request kind is not supported.');
  }
  const kind = kindValue as WorkflowInteractionKind;
  const context = readRequestField(request, 'context');

  if ((typeof registry !== 'object' && typeof registry !== 'function') || registry === null) {
    throw dispatchError('Workflow interaction registry must be an object.');
  }

  let descriptor: PropertyDescriptor | undefined;
  try {
    descriptor = Object.getOwnPropertyDescriptor(registry, kind);
  } catch (cause) {
    throw dispatchError(`Workflow interaction handler "${kind}" could not be inspected.`, cause);
  }

  if (descriptor === undefined) return UNHANDLED_RESULT;
  if (!('value' in descriptor) || typeof descriptor.value !== 'function') {
    throw dispatchError(`Workflow interaction handler "${kind}" is not a registered function.`);
  }

  try {
    const handler = descriptor.value as AnyWorkflowInteractionHandler;
    const value: unknown = await handler(context as never);
    return Object.freeze({ handled: true, value });
  } catch (cause) {
    throw new WorkflowInteractionHandlerError(kind, context, cause);
  }
}
