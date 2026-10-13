import { describe, expect, test, vi } from 'vitest';

import * as publicApi from '../index.js';

type Diagnostic = Readonly<{ code: string }>;
type Action<TContext> = Readonly<{
  id: string;
  label: string;
  requiredCapability: string;
  invoke(context: TContext): unknown;
}>;
type Lease<TContext> = Readonly<{
  isActive(): boolean;
  getBusinessActions(): readonly Action<TContext>[];
  subscribe(listener: () => void): Readonly<{ dispose(): void }>;
  dispose(): void;
}>;
type RegistrationHandle = Readonly<{ dispose(): void }>;
type RegisterResult =
  | Readonly<{ ok: true; registration: RegistrationHandle }>
  | Readonly<{ ok: false; diagnostic: Diagnostic }>;
type ActivationResult<TContext> =
  | Readonly<{ ok: true; lease: Lease<TContext> }>
  | Readonly<{ ok: false; diagnostic: Diagnostic }>;
type Registry<TContext> = Readonly<{
  register(input: unknown): RegisterResult;
  activate(input: unknown): Promise<ActivationResult<TContext>>;
  lookup(hostId: string, routeId: string): unknown;
  dispose(): void;
}>;
type HostRegistrationApi = Readonly<{
  HOST_REGISTRATION_PROTOCOL_VERSION?: unknown;
  HOST_REGISTRATION_MAX_CAPABILITIES?: unknown;
  HOST_REGISTRATION_MAX_BUSINESS_ACTIONS?: unknown;
  createHostRegistrationRegistry?: <TContext>() => Registry<TContext>;
}>;
type Acknowledgement = Readonly<{
  hostId: string;
  routeId: string;
  adapterId: string;
  protocolVersion: number;
  readonly [key: string]: unknown;
}>;

const api = publicApi as unknown as HostRegistrationApi;
const PROTOCOL = 1;
const HOST = 'consumer-host';
const ROUTE = '/orders/:id';
const ADAPTER = 'consumer-react';
const capability = 'orders.refund';
const context = Object.freeze({ sourceStep: Object.freeze({ id: 'order-step' }), path: Object.freeze(['orders']) });

const requireRegistry = <TContext,>(): Registry<TContext> => {
  expect(api.HOST_REGISTRATION_PROTOCOL_VERSION, 'public literal host-registration protocol').toBe(PROTOCOL);
  expect(api.createHostRegistrationRegistry, 'public registry factory').toBeTypeOf('function');
  if (typeof api.createHostRegistrationRegistry !== 'function') {
    throw new Error('Missing public createHostRegistrationRegistry');
  }
  return api.createHostRegistrationRegistry<TContext>();
};

const acknowledgement = (overrides: Record<string, unknown> = {}): Acknowledgement => Object.freeze({
  hostId: HOST,
  routeId: ROUTE,
  adapterId: ADAPTER,
  protocolVersion: PROTOCOL,
  ...overrides,
});

const registration = (
  handler = vi.fn(),
  overrides: Record<string, unknown> = {},
  handshake: (request: unknown) => Acknowledgement | PromiseLike<Acknowledgement> = vi.fn(async () => acknowledgement()),
) => ({
  hostId: HOST,
  routeId: ROUTE,
  protocolVersion: PROTOCOL,
  adapter: {
    id: ADAPTER,
    protocolVersion: PROTOCOL,
    capabilities: [capability],
    handshake,
  },
  businessActions: [{ id: 'refund', label: 'Refund order', requiredCapability: capability, handler }],
  ...overrides,
});

const activation = (overrides: Record<string, unknown> = {}) => ({
  hostId: HOST,
  routeId: ROUTE,
  adapterId: ADAPTER,
  protocolVersion: PROTOCOL,
  ...overrides,
});

const owned = (result: RegisterResult): RegistrationHandle => {
  expect(result.ok).toBe(true);
  if (!result.ok) throw new Error(`Registration failed: ${result.diagnostic.code}`);
  return result.registration;
};

const active = <TContext,>(result: ActivationResult<TContext>): Lease<TContext> => {
  expect(result.ok).toBe(true);
  if (!result.ok) throw new Error(`Activation failed: ${result.diagnostic.code}`);
  return result.lease;
};

const expectInactive = <TContext,>(result: ActivationResult<TContext>, code: string): void => {
  expect(result.ok).toBe(false);
  if (result.ok) throw new Error('Expected inactive activation');
  expect(result.diagnostic.code).toBe(code);
};

describe('Story 5.1 — public host registration lifecycle', () => {
  test('[P0] exact compatible identity is looked up and activated only after one acknowledged handshake', async () => {
    const registry = requireRegistry<typeof context>();
    const handshake = vi.fn(async (_request: unknown) => acknowledgement());
    const handle = owned(registry.register(registration(vi.fn(), {}, handshake)));

    expect(registry.lookup(HOST, ROUTE)).toMatchObject({
      hostId: HOST,
      routeId: ROUTE,
      protocolVersion: PROTOCOL,
      adapter: { id: ADAPTER, protocolVersion: PROTOCOL, capabilities: [capability] },
    });
    const lease = active(await registry.activate(activation()));
    expect(handshake).toHaveBeenCalledOnce();
    expect(handshake).toHaveBeenCalledWith(acknowledgement());
    expect(lease.isActive()).toBe(true);
    expect(lease.getBusinessActions().map(action => action.id)).toEqual(['refund']);
    handle.dispose();
  });

  test('[P0] consumer handshakes never receive mutable registry state as their receiver', async () => {
    const registry = requireRegistry<typeof context>();
    let observedReceiver: unknown = 'not-called';
    const handshake = vi.fn(function handshake(this: unknown): Acknowledgement {
      observedReceiver = this;
      return acknowledgement();
    });
    owned(registry.register(registration(vi.fn(), {}, handshake)));
    expect(active(await registry.activate(activation())).isActive()).toBe(true);
    expect(observedReceiver).toBeUndefined();
  });

  test('[P0] exposes only actions authorized by declared capabilities', async () => {
    const allowed = vi.fn();
    const denied = vi.fn();
    const registry = requireRegistry<typeof context>();
    owned(registry.register(registration(allowed, {
      businessActions: [
        { id: 'refund', label: 'Refund order', requiredCapability: capability, handler: allowed },
        { id: 'delete', label: 'Delete order', requiredCapability: 'orders.delete', handler: denied },
      ],
    })));
    const actions = active(await registry.activate(activation())).getBusinessActions();
    expect(actions.map(action => action.id)).toEqual(['refund']);
    actions[0]!.invoke(context);
    expect(allowed).toHaveBeenCalledWith(context);
    expect(denied).not.toHaveBeenCalled();
  });

  test('[P0] a missing exact host/route stays inactive and never fabricates a default owner', async () => {
    const registry = requireRegistry<typeof context>();
    expectInactive(await registry.activate(activation()), 'DESIGNER_HOST_REGISTRATION_MISSING');
    expect(registry.lookup(HOST, ROUTE)).toBeUndefined();
  });

  test('[P0] duplicate ownership rejects the contender and makes the tuple inactive', async () => {
    const registry = requireRegistry<typeof context>();
    const first = owned(registry.register(registration()));
    const duplicate = registry.register(registration());
    expect(duplicate).toMatchObject({ ok: false, diagnostic: { code: 'DESIGNER_HOST_REGISTRATION_DUPLICATE' } });
    expectInactive(await registry.activate(activation()), 'DESIGNER_HOST_REGISTRATION_DUPLICATE');
    first.dispose();
    const replacement = owned(registry.register(registration()));
    expect(active(await registry.activate(activation())).isActive()).toBe(true);
    replacement.dispose();
  });

  test('[P0] an unsupported registration protocol remains inspectable but cannot activate', async () => {
    const registry = requireRegistry<typeof context>();
    owned(registry.register(registration(vi.fn(), { protocolVersion: 2 })));
    expect(registry.lookup(HOST, ROUTE)).toMatchObject({ protocolVersion: 2 });
    expectInactive(await registry.activate(activation()), 'DESIGNER_HOST_REGISTRATION_PROTOCOL_INCOMPATIBLE');
  });

  test('[P0] an unsupported declared adapter protocol cannot handshake or expose actions', async () => {
    const registry = requireRegistry<typeof context>();
    const handshake = vi.fn(async () => acknowledgement());
    owned(registry.register(registration(vi.fn(), {
      adapter: { id: ADAPTER, protocolVersion: 2, capabilities: [capability], handshake },
    })));
    expectInactive(await registry.activate(activation()), 'DESIGNER_HOST_REGISTRATION_PROTOCOL_INCOMPATIBLE');
    expect(handshake).not.toHaveBeenCalled();
  });

  test('[P0] an unsupported activation protocol fails closed before the handshake', async () => {
    const registry = requireRegistry<typeof context>();
    const handshake = vi.fn(async () => acknowledgement());
    owned(registry.register(registration(vi.fn(), {}, handshake)));
    expectInactive(
      await registry.activate(activation({ protocolVersion: 2 })),
      'DESIGNER_HOST_REGISTRATION_PROTOCOL_INCOMPATIBLE',
    );
    expect(handshake).not.toHaveBeenCalled();
  });

  test('[P0] a handshake acknowledging another host cannot confer authority', async () => {
    const registry = requireRegistry<typeof context>();
    owned(registry.register(registration(vi.fn(), {}, vi.fn(async () => acknowledgement({ hostId: 'other' })))));
    expectInactive(await registry.activate(activation()), 'DESIGNER_HOST_REGISTRATION_HANDSHAKE_FAILED');
  });

  test('[P0] a handshake acknowledging another route cannot confer authority', async () => {
    const registry = requireRegistry<typeof context>();
    owned(registry.register(registration(vi.fn(), {}, vi.fn(async () => acknowledgement({ routeId: '/other' })))));
    expectInactive(await registry.activate(activation()), 'DESIGNER_HOST_REGISTRATION_HANDSHAKE_FAILED');
  });

  test('[P0] a handshake acknowledging another adapter cannot confer authority', async () => {
    const registry = requireRegistry<typeof context>();
    owned(registry.register(registration(vi.fn(), {}, vi.fn(async () => acknowledgement({ adapterId: 'other' })))));
    expectInactive(await registry.activate(activation()), 'DESIGNER_HOST_REGISTRATION_HANDSHAKE_FAILED');
  });

  test('[P0] a handshake acknowledging another protocol cannot confer authority', async () => {
    const registry = requireRegistry<typeof context>();
    owned(registry.register(registration(vi.fn(), {}, vi.fn(async () => acknowledgement({ protocolVersion: 2 })))));
    expectInactive(await registry.activate(activation()), 'DESIGNER_HOST_REGISTRATION_HANDSHAKE_FAILED');
  });

  test('[P0] a synchronous handshake failure exposes only a stable diagnostic code', async () => {
    const registry = requireRegistry<typeof context>();
    owned(registry.register(registration(vi.fn(), {}, vi.fn(() => {
      throw new Error('consumer secret must not become public diagnostic data');
    }))));
    const result = await registry.activate(activation());
    expectInactive(result, 'DESIGNER_HOST_REGISTRATION_HANDSHAKE_FAILED');
    if (!result.ok) expect('cause' in result.diagnostic).toBe(false);
  });

  test('[P0] an asynchronously rejected handshake exposes only a stable diagnostic code', async () => {
    const registry = requireRegistry<typeof context>();
    owned(registry.register(registration(
      vi.fn(),
      {},
      vi.fn(async () => Promise.reject(new Error('transport secret'))),
    )));
    const result = await registry.activate(activation());
    expectInactive(result, 'DESIGNER_HOST_REGISTRATION_HANDSHAKE_FAILED');
    if (!result.ok) expect('cause' in result.diagnostic).toBe(false);
  });

  test('[P0] accessor-backed acknowledgements fail with the stable handshake diagnostic', async () => {
    const registry = requireRegistry<typeof context>();
    const acknowledgementWithAccessor = Object.defineProperty(
      { routeId: ROUTE, adapterId: ADAPTER, protocolVersion: PROTOCOL },
      'hostId',
      {
        enumerable: true,
        get: () => {
          throw new Error('acknowledgement secret must not escape activate');
        },
      },
    );
    owned(registry.register(registration(
      vi.fn(),
      {},
      vi.fn(async () => acknowledgementWithAccessor as Acknowledgement),
    )));
    expectInactive(
      await registry.activate(activation()),
      'DESIGNER_HOST_REGISTRATION_HANDSHAKE_FAILED',
    );
  });

  test('[P0] disposing ownership during a delayed handshake prevents late resurrection', async () => {
    const registry = requireRegistry<typeof context>();
    let resolveHandshake!: (value: Acknowledgement) => void;
    const waiting = new Promise<Acknowledgement>(resolve => { resolveHandshake = resolve; });
    const handle = owned(registry.register(registration(vi.fn(), {}, vi.fn(() => waiting))));
    const pending = registry.activate(activation());
    handle.dispose();
    resolveHandshake(acknowledgement());
    expectInactive(await pending, 'DESIGNER_HOST_REGISTRATION_INACTIVE');
    expect(registry.lookup(HOST, ROUTE)).toBeUndefined();
  });

  test('[P0] disposal takes precedence when a delayed handshake later rejects', async () => {
    const registry = requireRegistry<typeof context>();
    let rejectHandshake!: (cause: Error) => void;
    const waiting = new Promise<Acknowledgement>((_resolve, reject) => { rejectHandshake = reject; });
    const handle = owned(registry.register(registration(vi.fn(), {}, vi.fn(() => waiting))));
    const pending = registry.activate(activation());
    handle.dispose();
    rejectHandshake(new Error('late transport rejection'));
    expectInactive(await pending, 'DESIGNER_HOST_REGISTRATION_INACTIVE');
  });

  test('[P0] revocation settles activation even when the handshake never settles', async () => {
    const registry = requireRegistry<typeof context>();
    const waiting = new Promise<Acknowledgement>(() => undefined);
    const handle = owned(registry.register(registration(vi.fn(), {}, vi.fn(() => waiting))));
    const pending = registry.activate(activation());
    handle.dispose();
    expectInactive(await pending, 'DESIGNER_HOST_REGISTRATION_INACTIVE');
  });

  test('[P0] a duplicate conflict takes precedence when a delayed handshake later rejects', async () => {
    const registry = requireRegistry<typeof context>();
    let rejectHandshake!: (cause: Error) => void;
    const waiting = new Promise<Acknowledgement>((_resolve, reject) => { rejectHandshake = reject; });
    owned(registry.register(registration(vi.fn(), {}, vi.fn(() => waiting))));
    const pending = registry.activate(activation());
    expect(registry.register(registration())).toMatchObject({
      ok: false,
      diagnostic: { code: 'DESIGNER_HOST_REGISTRATION_DUPLICATE' },
    });
    rejectHandshake(new Error('late duplicate transport rejection'));
    expectInactive(await pending, 'DESIGNER_HOST_REGISTRATION_INACTIVE');
  });

  test('[P0] registry disposal revokes leases, notifies once and is idempotent', async () => {
    const registry = requireRegistry<typeof context>();
    owned(registry.register(registration()));
    const lease = active(await registry.activate(activation()));
    const listener = vi.fn();
    lease.subscribe(listener);
    registry.dispose();
    registry.dispose();
    expect(lease.isActive()).toBe(false);
    expect(lease.getBusinessActions()).toEqual([]);
    expect(listener).toHaveBeenCalledOnce();
    expectInactive(await registry.activate(activation()), 'DESIGNER_HOST_REGISTRATION_INACTIVE');
  });

  test('[P0] stale action references cannot invoke trusted handlers after revocation', async () => {
    const handler = vi.fn();
    const registry = requireRegistry<typeof context>();
    const handle = owned(registry.register(registration(handler)));
    const lease = active(await registry.activate(activation()));
    const action = lease.getBusinessActions()[0]!;
    action.invoke(context);
    expect(handler).toHaveBeenCalledWith(context);
    handler.mockClear();
    handle.dispose();
    expect(() => action.invoke(context)).toThrowError(/inactive|disposed|revoked/i);
    expect(handler).not.toHaveBeenCalled();
  });

  test('[P0] lease and subscription disposal are independent from route ownership', async () => {
    const handler = vi.fn();
    const registry = requireRegistry<typeof context>();
    const ownership = owned(registry.register(registration(handler)));
    const firstLease = active(await registry.activate(activation()));
    const secondLease = active(await registry.activate(activation()));
    const savedAction = firstLease.getBusinessActions()[0]!;
    const listener = vi.fn();
    const subscription = firstLease.subscribe(listener);
    subscription.dispose();
    subscription.dispose();

    firstLease.dispose();
    firstLease.dispose();

    expect(firstLease.isActive()).toBe(false);
    expect(secondLease.isActive()).toBe(true);
    expect(listener).not.toHaveBeenCalled();
    expect(registry.lookup(HOST, ROUTE)).toMatchObject({ hostId: HOST, routeId: ROUTE });
    expect(() => savedAction.invoke(context)).toThrowError(/inactive|disposed|revoked/i);
    expect(handler).not.toHaveBeenCalled();
    expect(active(await registry.activate(activation())).isActive()).toBe(true);
    ownership.dispose();
  });

  test('[P0] duplicate listener subscriptions retain independent disposal ownership', async () => {
    const registry = requireRegistry<typeof context>();
    const ownership = owned(registry.register(registration()));
    const lease = active(await registry.activate(activation()));
    const listener = vi.fn();
    const first = lease.subscribe(listener);
    lease.subscribe(listener);
    first.dispose();
    ownership.dispose();
    expect(listener).toHaveBeenCalledOnce();
  });

  test('[P1] malformed declarations are rejected without creating lookup or handshake state', async () => {
    const registry = requireRegistry<typeof context>();
    const handshake = vi.fn(async () => acknowledgement());
    const result = registry.register(registration(vi.fn(), {
      adapter: { id: ADAPTER, protocolVersion: PROTOCOL, capabilities: [capability], handshake },
      businessActions: [{
        id: 'invalid-action',
        label: 'Invalid action',
        requiredCapability: capability,
        handler: 'not-a-function',
      }],
    }));
    expect(result).toMatchObject({
      ok: false,
      diagnostic: { code: 'DESIGNER_HOST_REGISTRATION_INVALID' },
    });
    expect(registry.lookup(HOST, ROUTE)).toBeUndefined();
    expectInactive(await registry.activate(activation()), 'DESIGNER_HOST_REGISTRATION_MISSING');
    expect(handshake).not.toHaveBeenCalled();
  });

  test('[P1] accessor-backed declarations and whitespace-only strings fail closed', () => {
    const registry = requireRegistry<typeof context>();
    const accessor = Object.defineProperty({}, 'hostId', {
      enumerable: true,
      get: () => {
        throw new Error('getter must not escape register');
      },
    });
    expect(registry.register(accessor)).toMatchObject({
      ok: false,
      diagnostic: { code: 'DESIGNER_HOST_REGISTRATION_INVALID' },
    });
    const statefulRead = vi.fn()
      .mockReturnValueOnce(HOST)
      .mockReturnValue('   ');
    const stateful = Object.defineProperty(registration(), 'hostId', {
      enumerable: true,
      get: statefulRead,
    });
    expect(registry.register(stateful)).toMatchObject({
      ok: false,
      diagnostic: { code: 'DESIGNER_HOST_REGISTRATION_INVALID' },
    });
    expect(statefulRead).not.toHaveBeenCalled();
    for (const malformed of [
      registration(vi.fn(), { hostId: '   ' }),
      registration(vi.fn(), { routeId: '\t' }),
      registration(vi.fn(), {
        adapter: {
          id: '\n',
          protocolVersion: PROTOCOL,
          capabilities: [capability],
          handshake: async () => acknowledgement(),
        },
      }),
      registration(vi.fn(), {
        businessActions: [{
          id: 'refund',
          label: '   ',
          requiredCapability: capability,
          handler: vi.fn(),
        }],
      }),
    ]) {
      expect(registry.register(malformed)).toMatchObject({
        ok: false,
        diagnostic: { code: 'DESIGNER_HOST_REGISTRATION_INVALID' },
      });
    }
  });

  test('[P1] exact declaration limits are admitted and limit-plus-one is rejected', async () => {
    expect(api.HOST_REGISTRATION_MAX_CAPABILITIES).toBeTypeOf('number');
    expect(api.HOST_REGISTRATION_MAX_BUSINESS_ACTIONS).toBeTypeOf('number');
    if (
      typeof api.HOST_REGISTRATION_MAX_CAPABILITIES !== 'number'
      || typeof api.HOST_REGISTRATION_MAX_BUSINESS_ACTIONS !== 'number'
    ) throw new Error('Missing public host-registration declaration limits');

    const registry = requireRegistry<typeof context>();
    const capabilities = Array.from(
      { length: api.HOST_REGISTRATION_MAX_CAPABILITIES },
      (_value, index) => `capability-${index}`,
    );
    const businessActions = Array.from(
      { length: api.HOST_REGISTRATION_MAX_BUSINESS_ACTIONS },
      (_value, index) => ({
        id: `action-${index}`,
        label: `Action ${index}`,
        requiredCapability: capabilities[0]!,
        handler: vi.fn(),
      }),
    );
    const exact = owned(registry.register(registration(vi.fn(), {
      adapter: {
        id: ADAPTER,
        protocolVersion: PROTOCOL,
        capabilities,
        handshake: async () => acknowledgement(),
      },
      businessActions,
    })));
    expect(active(await registry.activate(activation())).getBusinessActions()).toHaveLength(
      api.HOST_REGISTRATION_MAX_BUSINESS_ACTIONS,
    );
    exact.dispose();

    expect(registry.register(registration(vi.fn(), {
      adapter: {
        id: ADAPTER,
        protocolVersion: PROTOCOL,
        capabilities: [...capabilities, 'one-too-many'],
        handshake: async () => acknowledgement(),
      },
    }))).toMatchObject({
      ok: false,
      diagnostic: { code: 'DESIGNER_HOST_REGISTRATION_INVALID' },
    });
    expect(registry.lookup(HOST, ROUTE)).toBeUndefined();

    expect(registry.register(registration(vi.fn(), {
      businessActions: [...businessActions, {
        id: 'one-too-many',
        label: 'One too many',
        requiredCapability: capabilities[0]!,
        handler: vi.fn(),
      }],
    }))).toMatchObject({
      ok: false,
      diagnostic: { code: 'DESIGNER_HOST_REGISTRATION_INVALID' },
    });
    expect(registry.lookup(HOST, ROUTE)).toBeUndefined();
  });

  test('[P1] tuple-like separators in host and route IDs cannot collide', async () => {
    const registry = requireRegistry<typeof context>();
    const first = { hostId: 'a\u0000b', routeId: 'c' };
    const second = { hostId: 'a', routeId: 'b\u0000c' };
    owned(registry.register(registration(vi.fn(), first)));
    owned(registry.register(registration(vi.fn(), second)));
    expect(registry.lookup(first.hostId, first.routeId)).toMatchObject(first);
    expect(registry.lookup(second.hostId, second.routeId)).toMatchObject(second);
  });

  test('[P1] the same route ID in different hosts has independent ownership and disposal', async () => {
    const registry = requireRegistry<typeof context>();
    const first = owned(registry.register(registration()));
    owned(registry.register(registration(vi.fn(), { hostId: 'other-host' })));
    first.dispose();
    expect(registry.lookup(HOST, ROUTE)).toBeUndefined();
    expect(registry.lookup('other-host', ROUTE)).toMatchObject({ hostId: 'other-host', routeId: ROUTE });
  });

  test('[P1] declarations are snapshotted without freezing the caller-owned trusted source context', async () => {
    const registry = requireRegistry<typeof context>();
    const capabilities = [capability];
    const trustedSource = { mutableByHost: true };
    const handler = vi.fn((received: unknown) => received);
    owned(registry.register(registration(handler, {
      adapter: { id: ADAPTER, protocolVersion: PROTOCOL, capabilities, handshake: async () => acknowledgement() },
      trustedSource,
    })));
    capabilities.push('orders.delete');
    const metadata = registry.lookup(HOST, ROUTE) as { adapter: { capabilities: readonly string[] }; trustedSource: object };
    expect(metadata.adapter.capabilities).toEqual([capability]);
    expect(metadata.adapter.capabilities).not.toBe(capabilities);
    expect(metadata.trustedSource).toBe(trustedSource);
    expect(Object.isFrozen(trustedSource)).toBe(false);
  });
});
