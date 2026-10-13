import { describe, expect, it, vi } from 'vitest';

import * as publicApi from '../index.js';
import type { WorkflowInteractionKind } from '../index.js';

type Row = Readonly<Record<string, unknown>>;
type MutableRow = Record<string, unknown>;
type InteractionHandler = (context: unknown) => unknown | PromiseLike<unknown>;
type InteractionRegistry = Readonly<Partial<Record<WorkflowInteractionKind, InteractionHandler>>>;
type DispatchResult = Readonly<{ readonly handled: boolean; readonly value?: unknown }>;
type PublicFunction = (...args: unknown[]) => unknown;
type DeriveAvailability = (
  registry: object,
  capabilities: object,
  opaqueHostState?: unknown,
) => Row;

const INTERACTION_KINDS = [
  'ready',
  'nodeClick',
  'nodeDoubleClick',
  'nodeDrag',
  'nodeResize',
  'edgeClick',
  'designChange',
  'diagnostic',
  'error',
] as const satisfies readonly WorkflowInteractionKind[];

const BUSINESS_AFFORDANCE_KINDS = [
  'nodeClick',
  'nodeDoubleClick',
  'edgeClick',
  'diagnostic',
  'error',
] as const satisfies readonly WorkflowInteractionKind[];

const api = publicApi as unknown as Row;
const row = (value: unknown): Row => value as Row;

const requirePublicFunction = (name: string): PublicFunction => {
  const candidate = api[name];
  expect(candidate, `public ${name} contract`).toBeTypeOf('function');
  if (typeof candidate !== 'function') throw new Error(`Missing public ${name}`);
  return candidate as PublicFunction;
};

const defineHandlers = (handlers: object): InteractionRegistry =>
  requirePublicFunction('defineWorkflowInteractionHandlers')(handlers) as InteractionRegistry;

const dispatch = (
  registry: InteractionRegistry,
  kind: WorkflowInteractionKind,
  context: unknown,
): Promise<DispatchResult> =>
  requirePublicFunction('dispatchWorkflowInteraction')(
    registry,
    { kind, context },
  ) as Promise<DispatchResult>;

const derive = (
  registry: object,
  capabilities: object,
  opaqueHostState?: unknown,
): Row => (requirePublicFunction('deriveWorkflowInteractionAvailability') as DeriveAvailability)(
  registry,
  capabilities,
  opaqueHostState,
);

const createContext = (kind: WorkflowInteractionKind, input: object): Row =>
  requirePublicFunction('createWorkflowInteractionContext')(kind, input) as Row;

const applyPresentationEdit = (input: Row): Row =>
  requirePublicFunction('applyPresentationEdit')(input) as Row;

const computeInitialLayout = (input: Row): Row =>
  requirePublicFunction('computeInitialLayout')(input) as Row;

const computeWorkflowNavigation = (input: Row): Row =>
  requirePublicFunction('computeWorkflowNavigation')(input) as Row;

const capabilities = (moveNode = false, resizeNode = false): MutableRow => ({
  moveNode,
  resizeNode,
  editWaypoints: false,
  editNodeStyle: false,
  editEdgeStyle: false,
  collapseWorkflow: false,
});

const availabilityFor = (availability: Row, kind: WorkflowInteractionKind): Row =>
  row(availability[kind]);

const basePresentation = (): MutableRow => ({
  nodes: [{
    workflowPath: ['root'],
    nodeId: 'node-a',
    position: { x: 10, y: 20 },
    size: { width: 120, height: 60 },
    style: {},
  }],
  edges: [],
  workflows: [],
});

const applyMove = (): Row => applyPresentationEdit({
  presentation: basePresentation(),
  capabilities: capabilities(true, false),
  operation: {
    kind: 'moveNode',
    target: { workflowPath: ['root'], nodeId: 'node-a' },
    position: { x: 40, y: 80 },
  },
  options: { maxOperations: 10_000 },
});

const layoutRequest = (): Row => ({
  scene: {
    workflowPath: ['root'],
    workflows: [{ workflowPath: ['root'], entryStepIdentity: 'node-a' }],
    groups: [],
    nodes: [{
      id: 'node-a',
      workflowPath: ['root'],
      size: { width: 120, height: 60 },
    }],
    routes: [],
  },
  options: {
    direction: 'right',
    horizontalGap: 80,
    verticalGap: 40,
    workflowPadding: 24,
    groupPadding: 16,
    maxOperations: 10_000,
  },
});

const navigationRequest = (): Row => ({
  scene: {
    workflowPath: ['root'],
    nodes: [{
      id: 'node-a',
      workflowPath: ['root'],
      kind: 'step',
      bounds: { x: 10, y: 20, width: 120, height: 60 },
      accessibleName: 'Step node-a',
      visualLabel: 'node-a',
    }],
    routes: [],
  },
  viewport: { x: 0, y: 0, width: 480, height: 280, scale: 1, overscan: 40 },
  selection: { nodes: [], routes: [] },
  diagnostics: [],
  preferences: { reducedMotion: false, highContrast: false, pointer: 'fine' },
  semanticZoom: { overviewBelow: 0.3, detailAt: 0.75 },
  options: { maxOperations: 10_000, maxOverscan: 128 },
});

const assertDeepFrozen = (value: unknown, seen = new WeakSet<object>()): void => {
  if (value === null || typeof value !== 'object' || seen.has(value)) return;
  seen.add(value);
  expect(Object.isFrozen(value)).toBe(true);
  for (const child of Object.values(value as Record<string, unknown>)) {
    assertDeepFrozen(child, seen);
  }
};

const captureThrown = (operation: () => unknown): unknown => {
  try {
    operation();
  } catch (error) {
    return error;
  }
  throw new Error('Expected operation to throw');
};

describe('Story 4.3 — enforce opt-in business behavior', () => {
  it('keeps every absent interaction unhandled without observing or invoking anything reachable from context (AC1)', async () => {
    const methods = {
      open: vi.fn(),
      edit: vi.fn(),
      navigate: vi.fn(),
      persist: vi.fn(),
      fetch: vi.fn(),
      deploy: vi.fn(),
      reconnect: vi.fn(),
    };
    let observations = 0;
    const opaqueHostObject = new Proxy(methods, {
      get: () => { observations += 1; throw new Error('opaque value was read'); },
      getOwnPropertyDescriptor: () => { observations += 1; throw new Error('opaque value was reflected'); },
      getPrototypeOf: () => { observations += 1; throw new Error('opaque value prototype was read'); },
      has: () => { observations += 1; throw new Error('opaque value was queried'); },
      ownKeys: () => { observations += 1; throw new Error('opaque value was enumerated'); },
    });
    const context = Object.freeze({
      sourceWorkflow: opaqueHostObject,
      sourceStep: opaqueHostObject,
      sourceRoute: opaqueHostObject,
      designState: opaqueHostObject,
      nativeEvent: opaqueHostObject,
      hostExtension: opaqueHostObject,
    });
    const registry = defineHandlers({});
  
    for (const kind of INTERACTION_KINDS) {
      await expect(dispatch(registry, kind, context)).resolves.toEqual({ handled: false });
    }
  
    expect(observations).toBe(0);
    for (const method of Object.values(methods)) expect(method).not.toHaveBeenCalled();
  });

  it('advertises exactly the five business affordances whose exact handlers are registered (AC2)', () => {
    const handlers = Object.fromEntries(
      BUSINESS_AFFORDANCE_KINDS.map(kind => [kind, vi.fn()]),
    );
    const registry = defineHandlers(handlers);
  
    const first = derive(registry, capabilities());
    const second = derive(registry, capabilities());
  
    expect(first).toEqual(second);
    expect(Reflect.ownKeys(first)).toEqual(INTERACTION_KINDS);
    for (const kind of INTERACTION_KINDS) {
      const entry = availabilityFor(first, kind);
      const isBusinessAffordance = BUSINESS_AFFORDANCE_KINDS.includes(
        kind as (typeof BUSINESS_AFFORDANCE_KINDS)[number],
      );
      expect(entry.registered, `${kind}.registered`).toBe(isBusinessAffordance);
      expect(entry.advertised, `${kind}.advertised`).toBe(isBusinessAffordance);
      expect(typeof entry.registered).toBe('boolean');
      expect(typeof entry.advertised).toBe('boolean');
    }
    for (const handler of Object.values(handlers)) expect(handler).not.toHaveBeenCalled();
  });

  it('never infers an affordance from a related, wildcard, inherited, or truthy host field (AC2, AC6)', () => {
    const related = vi.fn();
    const relatedPolicy = derive(
      defineHandlers({ nodeDoubleClick: related }),
      capabilities(),
      { nodeClick: true, onNodeClick: related, canOpenNode: true },
    );
    expect(availabilityFor(relatedPolicy, 'nodeDoubleClick')).toMatchObject({
      registered: true,
      advertised: true,
    });
    expect(availabilityFor(relatedPolicy, 'nodeClick')).toMatchObject({
      registered: false,
      advertised: false,
    });
  
    const inheritedHandler = vi.fn();
    const inheritedInput = Object.create({ nodeClick: inheritedHandler }) as object;
    const inheritedPolicy = derive(defineHandlers(inheritedInput), capabilities());
    expect(availabilityFor(inheritedPolicy, 'nodeClick')).toMatchObject({
      registered: false,
      advertised: false,
    });
  
    const wildcardRegistry = Object.freeze(Object.assign(Object.create(null), {
      '*': vi.fn(),
    })) as object;
    expect(() => derive(wildcardRegistry, capabilities())).toThrow();
    expect(related).not.toHaveBeenCalled();
    expect(inheritedHandler).not.toHaveBeenCalled();
  });

  it('keeps node drag and resize capability independent from host notification registration in every matrix cell (AC3)', () => {
    for (const kind of ['nodeDrag', 'nodeResize'] as const) {
      for (const enabled of [false, true]) {
        for (const registered of [false, true]) {
          const handler = vi.fn();
          const registry = defineHandlers(registered ? { [kind]: handler } : {});
          const presentationCapabilities = capabilities(
            kind === 'nodeDrag' && enabled,
            kind === 'nodeResize' && enabled,
          );
  
          const entry = availabilityFor(
            derive(registry, presentationCapabilities),
            kind,
          );
  
          expect(entry.enabled, `${kind} enabled=${enabled} registered=${registered}`).toBe(enabled);
          expect(entry.notifiesHost, `${kind} enabled=${enabled} registered=${registered}`).toBe(registered);
          expect(entry.registered).toBe(registered);
          expect(handler).not.toHaveBeenCalled();
        }
      }
    }
  });

  it('treats designChange as an explicit observational dispatch after presentation editing (AC4)', async () => {
    const sourceWorkflow = { id: 'workflow-source' };
    const observed = vi.fn(() => 'observed-only');
    const registered = defineHandlers({ designChange: observed });
    const absent = defineHandlers({});
  
    const editResult = applyMove();
    expect(editResult.status).toBe('applied');
    expect(observed).not.toHaveBeenCalled();
  
    const context = createContext('designChange', {
      workflowPath: ['root'],
      sourceWorkflow,
      designState: row(editResult.presentation),
    });
    expect(observed).not.toHaveBeenCalled();
    await expect(dispatch(absent, 'designChange', context)).resolves.toEqual({ handled: false });
    expect(observed).not.toHaveBeenCalled();
  
    await expect(dispatch(registered, 'designChange', context)).resolves.toEqual({
      handled: true,
      value: 'observed-only',
    });
    expect(observed).toHaveBeenCalledTimes(1);
    expect(observed).toHaveBeenCalledWith(context);
    expect(context.sourceWorkflow).toBe(sourceWorkflow);
    expect(context.designState).toBe(editResult.presentation);
  });

  it('emits ready and error only through explicit dispatch, never during setup, context creation, layout, navigation, or editing (AC5)', async () => {
    const ready = vi.fn();
    const designChange = vi.fn();
    const error = vi.fn();
    const registry = defineHandlers({ ready, designChange, error });
    const sourceWorkflow = { id: 'workflow-source' };
    const failure = new Error('host-observed failure');
  
    const readyContext = createContext('ready', {
      workflowPath: ['root'],
      sourceWorkflow,
    });
    const errorContext = createContext('error', {
      workflowPath: ['root'],
      sourceWorkflow,
      error: failure,
    });
    expect(computeInitialLayout(layoutRequest()).status).toBe('layout');
    expect(computeWorkflowNavigation(navigationRequest()).status).toBe('computed');
    expect(applyMove().status).toBe('applied');
  
    expect(ready).not.toHaveBeenCalled();
    expect(designChange).not.toHaveBeenCalled();
    expect(error).not.toHaveBeenCalled();
  
    await expect(dispatch(registry, 'ready', readyContext)).resolves.toMatchObject({ handled: true });
    await expect(dispatch(registry, 'error', errorContext)).resolves.toMatchObject({ handled: true });
    expect(ready).toHaveBeenCalledTimes(1);
    expect(ready).toHaveBeenCalledWith(readyContext);
    expect(error).toHaveBeenCalledTimes(1);
    expect(error).toHaveBeenCalledWith(errorContext);
    expect(designChange).not.toHaveBeenCalled();
  });

  it('returns callback values to the dispatcher caller without applying proposed source, presentation, or routing replacements (AC4)', async () => {
    const sourceWorkflow = { id: 'source-workflow' };
    const sourceRoute = { id: 'source-route' };
    const presentation = Object.freeze({ marker: 'current-presentation' });
    const routingOutput = Object.freeze({ marker: 'current-routing' });
    const replacements = Object.freeze({
      sourceWorkflow: { id: 'replacement-workflow' },
      presentation: { marker: 'replacement-presentation' },
      routingOutput: { marker: 'replacement-routing' },
    });
    const handler = vi.fn(() => replacements);
    const registry = defineHandlers({ edgeClick: handler });
    const context = createContext('edgeClick', {
      workflowPath: ['root'],
      sourceWorkflow,
      sourceRoute,
    });
  
    const result = await dispatch(registry, 'edgeClick', context);
  
    expect(result).toEqual({ handled: true, value: replacements });
    expect(result.value).toBe(replacements);
    expect(context.sourceWorkflow).toBe(sourceWorkflow);
    expect(context.sourceRoute).toBe(sourceRoute);
    expect(presentation).toEqual({ marker: 'current-presentation' });
    expect(routingOutput).toEqual({ marker: 'current-routing' });
    expect(sourceWorkflow).toEqual({ id: 'source-workflow' });
    expect(sourceRoute).toEqual({ id: 'source-route' });
  });

  it('returns deeply frozen clone-safe policy without inspecting callback bodies or source/context objects (AC6)', () => {
    let callbackCalls = 0;
    let callbackReflections = 0;
    const callback = new Proxy(() => { callbackCalls += 1; }, {
      get: () => { callbackReflections += 1; throw new Error('callback body was inspected'); },
      getOwnPropertyDescriptor: () => {
        callbackReflections += 1;
        throw new Error('callback descriptor was inspected');
      },
      ownKeys: () => { callbackReflections += 1; throw new Error('callback was enumerated'); },
    });
    let opaqueObservations = 0;
    const opaqueSourceOrContext = new Proxy({}, {
      get: () => { opaqueObservations += 1; throw new Error('opaque source was read'); },
      getOwnPropertyDescriptor: () => {
        opaqueObservations += 1;
        throw new Error('opaque source was reflected');
      },
      ownKeys: () => { opaqueObservations += 1; throw new Error('opaque source was enumerated'); },
    });
  
    const policy = derive(
      defineHandlers({ nodeClick: callback }),
      capabilities(),
      opaqueSourceOrContext,
    );
  
    expect(callbackCalls).toBe(0);
    expect(callbackReflections).toBe(0);
    expect(opaqueObservations).toBe(0);
    assertDeepFrozen(policy);
    expect(structuredClone(policy)).toEqual(policy);
    for (const kind of INTERACTION_KINDS) {
      expect(typeof availabilityFor(policy, kind).registered).toBe('boolean');
      expect(typeof availabilityFor(policy, kind).advertised).toBe('boolean');
    }
  });

  it('rejects malformed registries and non-exact capability data through descriptor-safe contextual validation (AC6)', () => {
    let registryGetterCalls = 0;
    const accessorRegistry = Object.create(null) as MutableRow;
    Object.defineProperty(accessorRegistry, 'nodeClick', {
      enumerable: true,
      get: () => { registryGetterCalls += 1; return vi.fn(); },
    });
    Object.freeze(accessorRegistry);
    const registryError = captureThrown(() => derive(accessorRegistry, capabilities()));
    expect(String(registryError)).toMatch(/nodeClick|registry/i);
    expect(registryGetterCalls).toBe(0);
  
    for (const malformed of [1, 'true', null, undefined, { valueOf: () => true }]) {
      const malformedCapabilities = capabilities() as MutableRow;
      malformedCapabilities.moveNode = malformed;
      expect(() => derive(defineHandlers({}), malformedCapabilities)).toThrow(/moveNode|capabilit/i);
    }
  
    const inheritedCapabilities = Object.freeze(Object.create(capabilities(true, false))) as object;
    expect(() => derive(defineHandlers({}), inheritedCapabilities)).toThrow(/moveNode|capabilit/i);
  
    let capabilityGetterCalls = 0;
    const accessorCapabilities = capabilities() as MutableRow;
    Object.defineProperty(accessorCapabilities, 'moveNode', {
      enumerable: true,
      get: () => { capabilityGetterCalls += 1; return true; },
    });
    Object.freeze(accessorCapabilities);
    const capabilityError = captureThrown(() => derive(defineHandlers({}), accessorCapabilities));
    expect(String(capabilityError)).toMatch(/moveNode|capabilit/i);
    expect(capabilityGetterCalls).toBe(0);
  
    const registryCause = new Error('registry reflection failed');
    const reflectedRegistry = new Proxy(Object.freeze(Object.create(null)) as object, {
      getOwnPropertyDescriptor: () => { throw registryCause; },
      ownKeys: () => { throw registryCause; },
    });
    const reflectedRegistryError = captureThrown(() => derive(reflectedRegistry, capabilities()));
    expect(String(reflectedRegistryError)).toMatch(/registry/i);
    expect(row(reflectedRegistryError).cause).toBe(registryCause);
  
    const capabilityCause = new Error('capability reflection failed');
    const reflectedCapabilities = new Proxy(Object.freeze(capabilities()), {
      getOwnPropertyDescriptor: () => { throw capabilityCause; },
      ownKeys: () => { throw capabilityCause; },
    });
    const reflectedCapabilityError = captureThrown(() => derive(
      defineHandlers({}),
      reflectedCapabilities,
    ));
    expect(String(reflectedCapabilityError)).toMatch(/moveNode|capabilit/i);
    expect(row(reflectedCapabilityError).cause).toBe(capabilityCause);
  });
});
