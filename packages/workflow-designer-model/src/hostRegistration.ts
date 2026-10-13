export const HOST_REGISTRATION_PROTOCOL_VERSION = 1 as const;
export const HOST_REGISTRATION_MAX_CAPABILITIES = 128 as const;
export const HOST_REGISTRATION_MAX_BUSINESS_ACTIONS = 128 as const;

export type HostRegistrationDiagnosticCode =
  | 'DESIGNER_HOST_REGISTRATION_INVALID'
  | 'DESIGNER_HOST_REGISTRATION_MISSING'
  | 'DESIGNER_HOST_REGISTRATION_DUPLICATE'
  | 'DESIGNER_HOST_REGISTRATION_PROTOCOL_INCOMPATIBLE'
  | 'DESIGNER_HOST_REGISTRATION_HANDSHAKE_FAILED'
  | 'DESIGNER_HOST_REGISTRATION_INACTIVE';

export interface HostRegistrationDiagnostic {
  readonly code: HostRegistrationDiagnosticCode;
}

export interface HostRegistrationIdentity {
  readonly hostId: string;
  readonly routeId: string;
  readonly adapterId: string;
  readonly protocolVersion: typeof HOST_REGISTRATION_PROTOCOL_VERSION;
}

export type HostRegistrationAcknowledgement = HostRegistrationIdentity;

export interface HostRegistrationAdapter {
  readonly id: string;
  readonly protocolVersion: number;
  readonly capabilities: readonly string[];
  readonly handshake: (
    request: HostRegistrationIdentity,
  ) => HostRegistrationAcknowledgement | PromiseLike<HostRegistrationAcknowledgement>;
}

export interface HostBusinessActionRegistration<TContext> {
  readonly id: string;
  readonly label: string;
  readonly requiredCapability: string;
  readonly handler: (context: TContext) => unknown;
}

export interface HostRegistration<TContext, TTrustedSource = unknown> {
  readonly hostId: string;
  readonly routeId: string;
  readonly protocolVersion: number;
  readonly adapter: HostRegistrationAdapter;
  readonly businessActions?: readonly HostBusinessActionRegistration<TContext>[];
  readonly trustedSource?: TTrustedSource;
}

export interface HostRegistrationAdapterMetadata {
  readonly id: string;
  readonly protocolVersion: number;
  readonly capabilities: readonly string[];
}

export interface HostBusinessActionMetadata {
  readonly id: string;
  readonly label: string;
  readonly requiredCapability: string;
}

export interface HostRegistrationMetadata<TTrustedSource = unknown> {
  readonly hostId: string;
  readonly routeId: string;
  readonly protocolVersion: number;
  readonly adapter: HostRegistrationAdapterMetadata;
  readonly businessActions: readonly HostBusinessActionMetadata[];
  readonly trustedSource?: TTrustedSource;
}

export interface HostRegistrationActivation {
  readonly hostId: string;
  readonly routeId: string;
  readonly adapterId: string;
  readonly protocolVersion: number;
}

export interface ActiveHostBusinessAction<TContext> extends HostBusinessActionMetadata {
  readonly invoke: (context: TContext) => unknown;
}

export interface HostRegistrationSubscription {
  readonly dispose: () => void;
}

export interface ActiveHostRegistrationLease<TContext> {
  readonly isActive: () => boolean;
  readonly getBusinessActions: () => readonly ActiveHostBusinessAction<TContext>[];
  readonly subscribe: (listener: () => void) => HostRegistrationSubscription;
  readonly dispose: () => void;
}

export interface OwnedHostRegistration {
  readonly dispose: () => void;
}

export type HostRegistrationResult =
  | Readonly<{ readonly ok: true; readonly registration: OwnedHostRegistration }>
  | Readonly<{ readonly ok: false; readonly diagnostic: HostRegistrationDiagnostic }>;

export type HostRegistrationActivationResult<TContext> =
  | Readonly<{ readonly ok: true; readonly lease: ActiveHostRegistrationLease<TContext> }>
  | Readonly<{ readonly ok: false; readonly diagnostic: HostRegistrationDiagnostic }>;

export interface HostRegistrationRegistry<TContext, TTrustedSource = unknown> {
  readonly register: (
    registration: HostRegistration<TContext, TTrustedSource>,
  ) => HostRegistrationResult;
  readonly activate: (
    activation: HostRegistrationActivation,
  ) => Promise<HostRegistrationActivationResult<TContext>>;
  readonly lookup: (
    hostId: string,
    routeId: string,
  ) => HostRegistrationMetadata<TTrustedSource> | undefined;
  readonly dispose: () => void;
}

interface LeaseOwner<TContext> {
  readonly leases: Set<LeaseState<TContext>>;
}

interface StoredRegistration<TContext, TTrustedSource> extends LeaseOwner<TContext> {
  readonly metadata: HostRegistrationMetadata<TTrustedSource>;
  readonly capabilities: ReadonlySet<string>;
  readonly actions: readonly HostBusinessActionRegistration<TContext>[];
  readonly handshake: HostRegistrationAdapter['handshake'];
  readonly pendingActivations: Set<() => void>;
  conflicted: boolean;
  owned: boolean;
}

interface LeaseListener {
  readonly callback: () => void;
}

interface LeaseState<TContext> {
  readonly owner: LeaseOwner<TContext>;
  readonly listeners: Set<LeaseListener>;
  actions: readonly ActiveHostBusinessAction<TContext>[];
  active: boolean;
}

const diagnostic = (
  code: HostRegistrationDiagnosticCode,
): HostRegistrationDiagnostic => Object.freeze({ code });

const INVALID_REGISTRATION_RESULT: HostRegistrationResult = Object.freeze({
  ok: false,
  diagnostic: diagnostic('DESIGNER_HOST_REGISTRATION_INVALID'),
});
const INACTIVE_SUBSCRIPTION: HostRegistrationSubscription = Object.freeze({
  dispose: (): void => undefined,
});
const EMPTY_BUSINESS_ACTIONS: readonly never[] = Object.freeze([]);

const isNonEmptyString = (value: unknown): value is string =>
  typeof value === 'string' && value.trim().length > 0;

const isFiniteInteger = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value);

const snapshotRegistrationUnsafe = <TContext, TTrustedSource>(
  input: HostRegistration<TContext, TTrustedSource>,
): StoredRegistration<TContext, TTrustedSource> | undefined => {
  if (input === null || typeof input !== 'object') return undefined;
  const hostId = Object.getOwnPropertyDescriptor(input, 'hostId');
  const routeId = Object.getOwnPropertyDescriptor(input, 'routeId');
  const protocolVersion = Object.getOwnPropertyDescriptor(input, 'protocolVersion');
  const adapterProperty = Object.getOwnPropertyDescriptor(input, 'adapter');
  const businessActionsProperty = Object.getOwnPropertyDescriptor(input, 'businessActions');
  const trustedSourceProperty = Object.getOwnPropertyDescriptor(input, 'trustedSource');
  if (
    hostId === undefined
    || !Object.prototype.hasOwnProperty.call(hostId, 'value')
    || !isNonEmptyString(hostId.value)
    || routeId === undefined
    || !Object.prototype.hasOwnProperty.call(routeId, 'value')
    || !isNonEmptyString(routeId.value)
    || protocolVersion === undefined
    || !Object.prototype.hasOwnProperty.call(protocolVersion, 'value')
    || !isFiniteInteger(protocolVersion.value)
    || adapterProperty === undefined
    || !Object.prototype.hasOwnProperty.call(adapterProperty, 'value')
    || adapterProperty.value === null
    || typeof adapterProperty.value !== 'object'
    || (businessActionsProperty !== undefined
      && !Object.prototype.hasOwnProperty.call(businessActionsProperty, 'value'))
    || (trustedSourceProperty !== undefined
      && !Object.prototype.hasOwnProperty.call(trustedSourceProperty, 'value'))
  ) return undefined;

  const adapter = adapterProperty.value as object;
  const adapterId = Object.getOwnPropertyDescriptor(adapter, 'id');
  const adapterProtocolVersion = Object.getOwnPropertyDescriptor(adapter, 'protocolVersion');
  const adapterCapabilities = Object.getOwnPropertyDescriptor(adapter, 'capabilities');
  const adapterHandshake = Object.getOwnPropertyDescriptor(adapter, 'handshake');
  if (
    adapterId === undefined
    || !Object.prototype.hasOwnProperty.call(adapterId, 'value')
    || !isNonEmptyString(adapterId.value)
    || adapterProtocolVersion === undefined
    || !Object.prototype.hasOwnProperty.call(adapterProtocolVersion, 'value')
    || !isFiniteInteger(adapterProtocolVersion.value)
    || adapterCapabilities === undefined
    || !Object.prototype.hasOwnProperty.call(adapterCapabilities, 'value')
    || !Array.isArray(adapterCapabilities.value)
    || adapterHandshake === undefined
    || !Object.prototype.hasOwnProperty.call(adapterHandshake, 'value')
    || typeof adapterHandshake.value !== 'function'
  ) return undefined;

  const declaredCapabilities = adapterCapabilities.value as unknown[];
  const capabilityLength = Object.getOwnPropertyDescriptor(declaredCapabilities, 'length');
  if (
    capabilityLength === undefined
    || !Object.prototype.hasOwnProperty.call(capabilityLength, 'value')
    || !isFiniteInteger(capabilityLength.value)
    || capabilityLength.value > HOST_REGISTRATION_MAX_CAPABILITIES
  ) return undefined;
  const capabilities: string[] = [];
  const capabilitySet = new Set<string>();
  for (let index = 0; index < capabilityLength.value; index += 1) {
    const capability = Object.getOwnPropertyDescriptor(declaredCapabilities, index);
    if (
      capability === undefined
      || !Object.prototype.hasOwnProperty.call(capability, 'value')
      || !isNonEmptyString(capability.value)
      || capabilitySet.has(capability.value)
    ) return undefined;
    capabilitySet.add(capability.value);
    capabilities.push(capability.value);
  }

  const declaredActions = businessActionsProperty?.value ?? [];
  if (!Array.isArray(declaredActions)) return undefined;
  const actionLength = Object.getOwnPropertyDescriptor(declaredActions, 'length');
  if (
    actionLength === undefined
    || !Object.prototype.hasOwnProperty.call(actionLength, 'value')
    || !isFiniteInteger(actionLength.value)
    || actionLength.value > HOST_REGISTRATION_MAX_BUSINESS_ACTIONS
  ) return undefined;
  const actionIds = new Set<string>();
  const actions: HostBusinessActionRegistration<TContext>[] = [];
  const actionMetadata: HostBusinessActionMetadata[] = [];
  for (let index = 0; index < actionLength.value; index += 1) {
    const actionProperty = Object.getOwnPropertyDescriptor(declaredActions, index);
    if (
      actionProperty === undefined
      || !Object.prototype.hasOwnProperty.call(actionProperty, 'value')
      || actionProperty.value === null
      || typeof actionProperty.value !== 'object'
    ) return undefined;
    const action = actionProperty.value as object;
    const actionId = Object.getOwnPropertyDescriptor(action, 'id');
    const actionLabel = Object.getOwnPropertyDescriptor(action, 'label');
    const requiredCapability = Object.getOwnPropertyDescriptor(action, 'requiredCapability');
    const actionHandler = Object.getOwnPropertyDescriptor(action, 'handler');
    if (
      actionId === undefined
      || !Object.prototype.hasOwnProperty.call(actionId, 'value')
      || !isNonEmptyString(actionId.value)
      || actionIds.has(actionId.value)
      || actionLabel === undefined
      || !Object.prototype.hasOwnProperty.call(actionLabel, 'value')
      || !isNonEmptyString(actionLabel.value)
      || requiredCapability === undefined
      || !Object.prototype.hasOwnProperty.call(requiredCapability, 'value')
      || !isNonEmptyString(requiredCapability.value)
      || actionHandler === undefined
      || !Object.prototype.hasOwnProperty.call(actionHandler, 'value')
      || typeof actionHandler.value !== 'function'
    ) return undefined;
    actionIds.add(actionId.value);
    actions.push(Object.freeze({
      id: actionId.value,
      label: actionLabel.value,
      requiredCapability: requiredCapability.value,
      handler: actionHandler.value as (context: TContext) => unknown,
    }));
    actionMetadata.push(Object.freeze({
      id: actionId.value,
      label: actionLabel.value,
      requiredCapability: requiredCapability.value,
    }));
  }

  const adapterMetadata = Object.freeze({
    id: adapterId.value as string,
    protocolVersion: adapterProtocolVersion.value as number,
    capabilities: Object.freeze(capabilities),
  });
  const metadata: HostRegistrationMetadata<TTrustedSource> = Object.freeze({
    hostId: hostId.value as string,
    routeId: routeId.value as string,
    protocolVersion: protocolVersion.value as number,
    adapter: adapterMetadata,
    businessActions: Object.freeze(actionMetadata),
    ...(trustedSourceProperty === undefined
      ? {}
      : { trustedSource: trustedSourceProperty.value as TTrustedSource }),
  });
  return {
    metadata,
    capabilities: capabilitySet,
    actions: Object.freeze(actions),
    handshake: adapterHandshake.value as HostRegistrationAdapter['handshake'],
    leases: new Set(),
    pendingActivations: new Set(),
    conflicted: false,
    owned: true,
  };
};

const snapshotRegistration = <TContext, TTrustedSource>(
  input: HostRegistration<TContext, TTrustedSource>,
): StoredRegistration<TContext, TTrustedSource> | undefined => {
  try {
    return snapshotRegistrationUnsafe(input);
  } catch {
    return undefined;
  }
};

const revokeLease = <TContext>(state: LeaseState<TContext>): void => {
  if (!state.active) return;
  state.active = false;
  state.owner.leases.delete(state);
  const listeners = [...state.listeners];
  state.listeners.clear();
  for (const listener of listeners) {
    try {
      listener.callback();
    } catch {
      // Revocation must reach every subscriber even when one observer fails.
    }
  }
};

const revokeRegistration = <TContext, TTrustedSource>(
  registration: StoredRegistration<TContext, TTrustedSource>,
): void => {
  for (const cancel of registration.pendingActivations) cancel();
  registration.pendingActivations.clear();
  for (const lease of registration.leases) revokeLease(lease);
};

const inactiveInvocation = (): never => {
  throw new Error('Host registration action is inactive or revoked.');
};

const isAcknowledgement = (
  value: unknown,
  expected: HostRegistrationIdentity,
): boolean => {
  if (value === null || typeof value !== 'object') return false;
  try {
    const hostId = Object.getOwnPropertyDescriptor(value, 'hostId');
    const routeId = Object.getOwnPropertyDescriptor(value, 'routeId');
    const adapterId = Object.getOwnPropertyDescriptor(value, 'adapterId');
    const protocolVersion = Object.getOwnPropertyDescriptor(value, 'protocolVersion');
    return hostId?.value === expected.hostId
      && Object.prototype.hasOwnProperty.call(hostId, 'value')
      && routeId?.value === expected.routeId
      && Object.prototype.hasOwnProperty.call(routeId, 'value')
      && adapterId?.value === expected.adapterId
      && Object.prototype.hasOwnProperty.call(adapterId, 'value')
      && protocolVersion?.value === expected.protocolVersion
      && Object.prototype.hasOwnProperty.call(protocolVersion, 'value');
  } catch {
    return false;
  }
};

/** Creates an isolated registry. Construction does not install globals or register any route. */
export const createHostRegistrationRegistry = <TContext, TTrustedSource = unknown>(): HostRegistrationRegistry<
  TContext,
  TTrustedSource
> => {
  const registrations = new Map<string, Map<string, StoredRegistration<TContext, TTrustedSource>>>();
  let disposed = false;

  const find = (hostId: string, routeId: string): StoredRegistration<TContext, TTrustedSource> | undefined =>
    registrations.get(hostId)?.get(routeId);

  const remove = (registration: StoredRegistration<TContext, TTrustedSource>): void => {
    const routes = registrations.get(registration.metadata.hostId);
    if (routes?.get(registration.metadata.routeId) !== registration) return;
    routes.delete(registration.metadata.routeId);
    if (routes.size === 0) registrations.delete(registration.metadata.hostId);
  };

  const register = (
    input: HostRegistration<TContext, TTrustedSource>,
  ): HostRegistrationResult => {
    if (disposed) return Object.freeze({
      ok: false,
      diagnostic: diagnostic('DESIGNER_HOST_REGISTRATION_INACTIVE'),
    });
    const registration = snapshotRegistration(input);
    if (registration === undefined) return INVALID_REGISTRATION_RESULT;
    const existing = find(registration.metadata.hostId, registration.metadata.routeId);
    if (existing !== undefined) {
      existing.conflicted = true;
      revokeRegistration(existing);
      return Object.freeze({
        ok: false,
        diagnostic: diagnostic('DESIGNER_HOST_REGISTRATION_DUPLICATE'),
      });
    }
    let routes = registrations.get(registration.metadata.hostId);
    if (routes === undefined) {
      routes = new Map();
      registrations.set(registration.metadata.hostId, routes);
    }
    routes.set(registration.metadata.routeId, registration);

    let handleDisposed = false;
    const owned = Object.freeze({
      dispose: (): void => {
        if (handleDisposed) return;
        handleDisposed = true;
        registration.owned = false;
        remove(registration);
        revokeRegistration(registration);
      },
    });
    return Object.freeze({ ok: true, registration: owned });
  };

  const activate = async (
    activation: HostRegistrationActivation,
  ): Promise<HostRegistrationActivationResult<TContext>> => {
    if (disposed) return Object.freeze({
      ok: false,
      diagnostic: diagnostic('DESIGNER_HOST_REGISTRATION_INACTIVE'),
    });
    if (
      activation === null
      || typeof activation !== 'object'
      || !isNonEmptyString(activation.hostId)
      || !isNonEmptyString(activation.routeId)
      || !isNonEmptyString(activation.adapterId)
      || !isFiniteInteger(activation.protocolVersion)
    ) return Object.freeze({
      ok: false,
      diagnostic: diagnostic('DESIGNER_HOST_REGISTRATION_INVALID'),
    });
    const registration = find(activation.hostId, activation.routeId);
    if (registration === undefined) return Object.freeze({
      ok: false,
      diagnostic: diagnostic('DESIGNER_HOST_REGISTRATION_MISSING'),
    });
    if (registration.conflicted) return Object.freeze({
      ok: false,
      diagnostic: diagnostic('DESIGNER_HOST_REGISTRATION_DUPLICATE'),
    });
    if (
      registration.metadata.protocolVersion !== HOST_REGISTRATION_PROTOCOL_VERSION
      || registration.metadata.adapter.protocolVersion !== HOST_REGISTRATION_PROTOCOL_VERSION
      || activation.protocolVersion !== HOST_REGISTRATION_PROTOCOL_VERSION
      || activation.adapterId !== registration.metadata.adapter.id
    ) return Object.freeze({
      ok: false,
      diagnostic: diagnostic('DESIGNER_HOST_REGISTRATION_PROTOCOL_INCOMPATIBLE'),
    });

    const request: HostRegistrationIdentity = Object.freeze({
      hostId: activation.hostId,
      routeId: activation.routeId,
      adapterId: activation.adapterId,
      protocolVersion: HOST_REGISTRATION_PROTOCOL_VERSION,
    });
    const revoked = Symbol('host-registration-revoked');
    let cancelPending!: () => void;
    const cancellation = new Promise<typeof revoked>(resolve => {
      cancelPending = (): void => resolve(revoked);
    });
    registration.pendingActivations.add(cancelPending);
    let handshake: Promise<
      | Readonly<{ readonly status: 'fulfilled'; readonly value: unknown }>
      | Readonly<{ readonly status: 'rejected' }>
    >;
    const handshakeCallback = registration.handshake;
    try {
      handshake = Promise.resolve(handshakeCallback(request)).then(
        value => Object.freeze({ status: 'fulfilled' as const, value }),
        () => Object.freeze({ status: 'rejected' as const }),
      );
    } catch {
      handshake = Promise.resolve(Object.freeze({ status: 'rejected' as const }));
    }
    const outcome = await Promise.race([handshake, cancellation]);
    registration.pendingActivations.delete(cancelPending);
    if (
      outcome === revoked
      || disposed
      || !registration.owned
      || registration.conflicted
      || find(activation.hostId, activation.routeId) !== registration
    ) return Object.freeze({
      ok: false,
      diagnostic: diagnostic('DESIGNER_HOST_REGISTRATION_INACTIVE'),
    });
    if (outcome.status === 'rejected') return Object.freeze({
      ok: false,
      diagnostic: diagnostic('DESIGNER_HOST_REGISTRATION_HANDSHAKE_FAILED'),
    });
    const acknowledged = isAcknowledgement(outcome.value, request);
    if (
      disposed
      || !registration.owned
      || registration.conflicted
      || find(activation.hostId, activation.routeId) !== registration
    ) return Object.freeze({
      ok: false,
      diagnostic: diagnostic('DESIGNER_HOST_REGISTRATION_INACTIVE'),
    });
    if (!acknowledged) return Object.freeze({
      ok: false,
      diagnostic: diagnostic('DESIGNER_HOST_REGISTRATION_HANDSHAKE_FAILED'),
    });

    const state: LeaseState<TContext> = {
      owner: registration,
      listeners: new Set(),
      actions: EMPTY_BUSINESS_ACTIONS,
      active: true,
    };
    const actions: ActiveHostBusinessAction<TContext>[] = [];
    for (const action of registration.actions) {
      if (!registration.capabilities.has(action.requiredCapability)) continue;
      actions.push(Object.freeze({
        id: action.id,
        label: action.label,
        requiredCapability: action.requiredCapability,
        invoke: (context: TContext): unknown => state.active
          ? action.handler(context)
          : inactiveInvocation(),
      }));
    }
    state.actions = Object.freeze(actions);
    registration.leases.add(state);

    const lease: ActiveHostRegistrationLease<TContext> = Object.freeze({
      isActive: (): boolean => state.active,
      getBusinessActions: (): readonly ActiveHostBusinessAction<TContext>[] =>
        state.active ? state.actions : EMPTY_BUSINESS_ACTIONS,
      subscribe: (listener: () => void): HostRegistrationSubscription => {
        if (typeof listener !== 'function' || !state.active) return INACTIVE_SUBSCRIPTION;
        const record = Object.freeze({ callback: listener });
        state.listeners.add(record);
        let subscriptionDisposed = false;
        return Object.freeze({
          dispose: (): void => {
            if (subscriptionDisposed) return;
            subscriptionDisposed = true;
            state.listeners.delete(record);
          },
        });
      },
      dispose: (): void => revokeLease(state),
    });
    return Object.freeze({ ok: true, lease });
  };

  const registry: HostRegistrationRegistry<TContext, TTrustedSource> = {
    register,
    activate,
    lookup: (hostId, routeId) => {
      if (disposed) return undefined;
      return find(hostId, routeId)?.metadata;
    },
    dispose: (): void => {
      if (disposed) return;
      disposed = true;
      for (const routes of registrations.values()) {
        for (const registration of routes.values()) {
          registration.owned = false;
          revokeRegistration(registration);
        }
      }
      registrations.clear();
    },
  };
  return Object.freeze(registry);
};
