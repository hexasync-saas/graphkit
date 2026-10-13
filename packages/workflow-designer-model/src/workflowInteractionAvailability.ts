import type { WorkflowPresentationCapabilities } from './presentationEditing.js';
import {
  WORKFLOW_INTERACTION_KINDS,
  type WorkflowInteractionHandlers,
  type WorkflowInteractionKind,
} from './workflowInteractions.js';

/** Availability shared by every renderer-neutral workflow interaction. */
export interface WorkflowInteractionAvailabilityEntry {
  readonly registered: boolean;
  readonly advertised: boolean;
}

/** Independent presentation-edit and host-notification availability for drag and resize. */
export interface WorkflowPresentationInteractionAvailabilityEntry
  extends WorkflowInteractionAvailabilityEntry {
  readonly enabled: boolean;
  readonly notifiesHost: boolean;
}

/** Exact per-kind interaction policy consumed by renderer adapters. */
export interface WorkflowInteractionAvailability {
  readonly ready: WorkflowInteractionAvailabilityEntry;
  readonly nodeClick: WorkflowInteractionAvailabilityEntry;
  readonly nodeDoubleClick: WorkflowInteractionAvailabilityEntry;
  readonly nodeDrag: WorkflowPresentationInteractionAvailabilityEntry;
  readonly nodeResize: WorkflowPresentationInteractionAvailabilityEntry;
  readonly edgeClick: WorkflowInteractionAvailabilityEntry;
  readonly designChange: WorkflowInteractionAvailabilityEntry;
  readonly diagnostic: WorkflowInteractionAvailabilityEntry;
  readonly error: WorkflowInteractionAvailabilityEntry;
}

export type WorkflowInteractionAvailabilityFor<
  TKind extends WorkflowInteractionKind,
> = WorkflowInteractionAvailability[TKind];

class WorkflowInteractionAvailabilityError extends TypeError {
  override readonly cause: unknown;

  constructor(message: string, cause?: unknown) {
    super(message, { cause });
    this.name = 'WorkflowInteractionAvailabilityError';
    this.cause = cause;
  }
}

type RuntimeWorkflowInteractionHandlers = Readonly<
  Partial<Record<WorkflowInteractionKind, (...args: never[]) => unknown>>
>;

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

const BUSINESS_AFFORDANCE_LOOKUP: Readonly<
  Partial<Record<WorkflowInteractionKind, true>>
> = Object.freeze({
  nodeClick: true,
  nodeDoubleClick: true,
  edgeClick: true,
  diagnostic: true,
  error: true,
});

const availabilityError = (
  message: string,
  cause?: unknown,
): WorkflowInteractionAvailabilityError =>
  new WorkflowInteractionAvailabilityError(message, cause);

const inspectRegistry = (
  registry: RuntimeWorkflowInteractionHandlers,
): Readonly<Record<WorkflowInteractionKind, boolean>> => {
  if ((typeof registry !== 'object' && typeof registry !== 'function') || registry === null) {
    throw availabilityError('Workflow interaction availability registry must be an object.');
  }

  let keys: readonly PropertyKey[];
  let frozen: boolean;
  try {
    keys = Reflect.ownKeys(registry);
    frozen = Object.isFrozen(registry);
  } catch (cause) {
    throw availabilityError(
      'Workflow interaction availability registry could not be inspected.',
      cause,
    );
  }

  if (!frozen) {
    throw availabilityError('Workflow interaction availability registry must be frozen.');
  }

  for (const key of keys) {
    if (
      typeof key !== 'string'
      || INTERACTION_KIND_LOOKUP[key as WorkflowInteractionKind] !== true
    ) {
      throw availabilityError(
        `Unknown workflow interaction availability registry key "${String(key)}".`,
      );
    }
  }

  const registered = Object.create(null) as Record<WorkflowInteractionKind, boolean>;
  for (const kind of WORKFLOW_INTERACTION_KINDS) {
    if (!keys.includes(kind)) {
      registered[kind] = false;
      continue;
    }

    let descriptor: PropertyDescriptor | undefined;
    try {
      descriptor = Object.getOwnPropertyDescriptor(registry, kind);
    } catch (cause) {
      throw availabilityError(
        `Workflow interaction availability registry handler "${kind}" could not be inspected.`,
        cause,
      );
    }

    if (descriptor === undefined) {
      throw availabilityError(
        `Workflow interaction availability registry handler "${kind}" disappeared during inspection.`,
      );
    }
    if (!('value' in descriptor)) {
      throw availabilityError(
        `Workflow interaction availability registry handler "${kind}" must be an own data property.`,
      );
    }
    if (typeof descriptor.value !== 'function') {
      throw availabilityError(
        `Workflow interaction availability registry handler "${kind}" must be a function.`,
      );
    }
    registered[kind] = true;
  }

  return Object.freeze(registered);
};

const readCapability = (
  capabilities: WorkflowPresentationCapabilities,
  capability: 'moveNode' | 'resizeNode',
): boolean => {
  if (typeof capabilities !== 'object' || capabilities === null) {
    throw availabilityError('Workflow presentation capabilities must be an object.');
  }

  let descriptor: PropertyDescriptor | undefined;
  try {
    descriptor = Object.getOwnPropertyDescriptor(capabilities, capability);
  } catch (cause) {
    throw availabilityError(
      `Workflow presentation capability "${capability}" could not be inspected.`,
      cause,
    );
  }

  if (descriptor === undefined || !('value' in descriptor)) {
    throw availabilityError(
      `Workflow presentation capability "${capability}" must be an own data property.`,
    );
  }
  if (typeof descriptor.value !== 'boolean') {
    throw availabilityError(
      `Workflow presentation capability "${capability}" must be a boolean.`,
    );
  }
  return descriptor.value;
};

const basicAvailability = (
  registered: boolean,
  advertised: boolean,
): WorkflowInteractionAvailabilityEntry => Object.freeze({ registered, advertised });

const presentationAvailability = (
  registered: boolean,
  enabled: boolean,
): WorkflowPresentationInteractionAvailabilityEntry => Object.freeze({
  registered,
  advertised: enabled,
  enabled,
  notifiesHost: registered,
});

/**
 * Derive renderer-facing interaction policy without inspecting callbacks, workflow
 * source, interaction contexts, or other host-owned values.
 */
export const deriveWorkflowInteractionAvailability = (
  registry: WorkflowInteractionHandlers,
  capabilities: WorkflowPresentationCapabilities,
): WorkflowInteractionAvailability => {
  const registered = inspectRegistry(registry);
  const moveNode = readCapability(capabilities, 'moveNode');
  const resizeNode = readCapability(capabilities, 'resizeNode');

  const availability = Object.create(null) as Record<
    WorkflowInteractionKind,
    WorkflowInteractionAvailabilityEntry
  >;

  for (const kind of WORKFLOW_INTERACTION_KINDS) {
    if (kind === 'nodeDrag') {
      availability[kind] = presentationAvailability(registered[kind], moveNode);
      continue;
    }
    if (kind === 'nodeResize') {
      availability[kind] = presentationAvailability(registered[kind], resizeNode);
      continue;
    }
    availability[kind] = basicAvailability(
      registered[kind],
      registered[kind] && BUSINESS_AFFORDANCE_LOOKUP[kind] === true,
    );
  }

  return Object.freeze(availability) as unknown as WorkflowInteractionAvailability;
};
