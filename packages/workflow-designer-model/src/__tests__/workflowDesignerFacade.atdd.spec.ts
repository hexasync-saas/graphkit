import { describe, expect, it, vi } from 'vitest';

import {
  WorkflowDesignerDisposedError,
  createWorkflowDesignerFacade,
  defineWorkflowDesign,
  defineWorkflowInteractionHandlers,
  deriveWorkflowInteractionAvailability,
  type InitialLayoutRequest,
  type WorkflowDesign,
  type WorkflowDesignerFacade,
  type WorkflowNavigationRequest,
  type WorkflowInteractionHandlers,
  type WorkflowPresentationCapabilities,
} from '../index.js';
import { applyRendererWorkflowDesign } from '../workflowDesignerFacade.js';

type Row = Readonly<Record<string, unknown>>;
type MutableRow = Record<string, unknown>;

type MutableCapabilities = {
  -readonly [K in keyof WorkflowPresentationCapabilities]: WorkflowPresentationCapabilities[K];
};

const capabilities = (): MutableCapabilities => ({
  moveNode: true,
  resizeNode: true,
  editWaypoints: true,
  editNodeStyle: true,
  editEdgeStyle: true,
  collapseWorkflow: true,
});

const interactionCallbacks = () => ({
  ready: vi.fn(),
  nodeClick: vi.fn(),
  nodeDoubleClick: vi.fn(),
  nodeDrag: vi.fn(),
  nodeResize: vi.fn(),
  edgeClick: vi.fn(),
  designChange: vi.fn(),
  diagnostic: vi.fn(),
  error: vi.fn(),
});

const design = (): WorkflowDesign => defineWorkflowDesign({
  schemaVersion: 1,
  workflowPath: ['root'],
  nodes: {
    'node-a': {
      workflowPath: ['root'],
      nodeId: 'node-a',
      position: { x: 777, y: 333 },
      size: { width: 240, height: 120 },
      style: { color: 'amber', metadata: { retained: true } },
    },
    'node-b': {
      workflowPath: ['root'],
      nodeId: 'node-b',
      position: { x: 990, y: 510 },
      size: { width: 180, height: 90 },
      style: { color: 'blue' },
    },
  },
  edges: {
    'route-a-b': {
      workflowPath: ['root'],
      edgeId: 'route-a-b',
      waypoints: [{ x: 900, y: 400 }],
      style: { dashed: true },
    },
  },
  workflows: {
    nested: {
      workflowPath: ['root'],
      workflowId: 'nested',
      collapsed: false,
    },
  },
});

const topology = (current: WorkflowDesign) => ({
  nodes: Object.values(current.nodes).map(node => ({
    workflowPath: node.workflowPath,
    nodeId: node.nodeId,
  })),
  edges: Object.values(current.edges).map(edge => ({
    workflowPath: edge.workflowPath,
    edgeId: edge.edgeId,
  })),
  workflows: Object.values(current.workflows ?? {}).map(workflow => ({
    workflowPath: workflow.workflowPath,
    workflowId: workflow.workflowId,
  })),
});

const layoutRequestFor = (current: WorkflowDesign): InitialLayoutRequest => ({
  scene: {
    workflowPath: current.workflowPath,
    workflows: [{ workflowPath: current.workflowPath, entryStepIdentity: 'node-a' }],
    groups: [],
    nodes: Object.values(current.nodes).map(node => ({
      id: node.nodeId,
      workflowPath: node.workflowPath,
      size: node.size ?? { width: 120, height: 60 },
    })),
    routes: [{
      id: 'route-a-b',
      workflowPath: current.workflowPath,
      source: { workflowPath: current.workflowPath, id: 'node-a' },
      target: { workflowPath: current.workflowPath, id: 'node-b' },
    }],
  },
  options: {
    direction: 'right',
    horizontalGap: 80,
    verticalGap: 40,
    workflowPadding: 24,
    groupPadding: 16,
    maxOperations: 100_000,
  },
});

const navigationRequestFor = (current: WorkflowDesign): WorkflowNavigationRequest => ({
  scene: {
    workflowPath: current.workflowPath,
    nodes: Object.values(current.nodes).map(node => ({
      id: node.nodeId,
      workflowPath: node.workflowPath,
      kind: 'step',
      bounds: {
        x: node.position?.x ?? 0,
        y: node.position?.y ?? 0,
        width: node.size?.width ?? 120,
        height: node.size?.height ?? 60,
      },
      accessibleName: `Step ${node.nodeId}`,
      visualLabel: node.nodeId,
    })),
    routes: [],
  },
  viewport: { x: 0, y: 0, width: 1_600, height: 900, scale: 1, overscan: 40 },
  selection: { nodes: [], routes: [] },
  diagnostics: [],
  preferences: { reducedMotion: false, highContrast: false, pointer: 'fine' },
  semanticZoom: { overviewBelow: 0.3, detailAt: 0.75 },
  options: { maxOperations: 100_000, maxOverscan: 128 },
});

const createHarness = (input: Readonly<{
  initialDesign?: WorkflowDesign;
  handlers?: WorkflowInteractionHandlers;
  capabilities?: WorkflowPresentationCapabilities;
}> = {}) => {
  const initialDesign = input.initialDesign ?? design();
  const layoutRequest = vi.fn((current: WorkflowDesign) => layoutRequestFor(current));
  const navigationRequest = vi.fn((current: WorkflowDesign) => navigationRequestFor(current));
  const facade = createWorkflowDesignerFacade({
    initialDesign,
    topology: topology(initialDesign),
    layoutRequest,
    navigationRequest,
    handlers: input.handlers ?? defineWorkflowInteractionHandlers({}),
    capabilities: input.capabilities ?? capabilities(),
  });
  return { facade, layoutRequest, navigationRequest };
};

const captureThrown = (operation: () => unknown): unknown => {
  try {
    operation();
  } catch (error) {
    return error;
  }
  throw new Error('Expected operation to throw');
};

const copyAsNonEnumerable = (
  source: Row,
  omitted: readonly PropertyKey[] = [],
): MutableRow => {
  const copy = Object.create(null) as MutableRow;
  for (const key of Reflect.ownKeys(source)) {
    if (omitted.includes(key)) continue;
    const descriptor = Object.getOwnPropertyDescriptor(source, key);
    if (descriptor === undefined) throw new Error('Test request changed during copy');
    Object.defineProperty(copy, key, { ...descriptor, enumerable: false });
  }
  return copy;
};

describe('Story 4.4 facade regressions after the WorkflowDesign cutover', () => {
  /**
   * REGRESSION — the FIRST layout of a workflow was computed, rendered, and thrown away.
   *
   * The geometry write-back was `Object.entries(prior.nodes).map(...)`, so a laid-out node with no
   * existing design entry had nowhere to land. That is the most common path there is: the first time a
   * workflow is opened its design is `{nodes: {}, edges: {}}`. `relayout()` returned a successful
   * `InitialLayoutResult`, the host rendered the auto-layout and the user saw it — and
   * `getCurrentDesign()` still held no geometry, so the design persisted to IndexedDB was unpositioned
   * and everything snapped back on reload. A success answered for work that was not recorded.
   */
  it('records geometry for nodes a first layout places but the design has no entry for', () => {
    const seeded = design();
    const emptyDesign = defineWorkflowDesign({
      schemaVersion: 1,
      workflowPath: [...seeded.workflowPath],
      nodes: {},
      edges: {},
    });
    const facade = createWorkflowDesignerFacade({
      initialDesign: emptyDesign,
      // The topology still names both nodes: it is the authority on what may be added.
      topology: topology(seeded),
      layoutRequest: () => layoutRequestFor(seeded),
      navigationRequest: () => navigationRequestFor(seeded),
      handlers: defineWorkflowInteractionHandlers({}),
      capabilities: capabilities(),
    });

    const result = facade.relayout();
    expect(result.nodes.length).toBeGreaterThan(0);

    const current = facade.getCurrentDesign();
    expect(Object.keys(current.nodes)).toEqual(result.nodes.map(node => node.id).sort());
    for (const node of result.nodes) {
      expect(current.nodes[node.id]).toMatchObject({
        nodeId: node.id,
        position: { x: node.bounds.x, y: node.bounds.y },
        size: { width: node.bounds.width, height: node.bounds.height },
      });
    }
    // And the design it now holds is still a legal WorkflowDesign.
    expect(() => defineWorkflowDesign(current)).not.toThrow();
    facade.dispose();
  });

  it('never adds a laid-out node the topology does not name', () => {
    const seeded = design();
    const emptyDesign = defineWorkflowDesign({
      schemaVersion: 1,
      workflowPath: [...seeded.workflowPath],
      nodes: {},
      edges: {},
    });
    const narrowTopology = {
      ...topology(seeded),
      nodes: topology(seeded).nodes.slice(0, 1),
    };
    const facade = createWorkflowDesignerFacade({
      initialDesign: emptyDesign,
      topology: narrowTopology,
      layoutRequest: () => layoutRequestFor(seeded),
      navigationRequest: () => navigationRequestFor(seeded),
      handlers: defineWorkflowInteractionHandlers({}),
      capabilities: capabilities(),
    });

    facade.relayout();
    expect(Object.keys(facade.getCurrentDesign().nodes))
      .toEqual(narrowTopology.nodes.map(node => node.nodeId));
    facade.dispose();
  });

  it('composes layout and navigation overrides without invoking replaced accessors', () => {
    const initialDesign = design();
    const layoutPresentationGetter = vi.fn(() => {
      throw new Error('layout presentation accessor invoked');
    });
    const layoutRelayoutGetter = vi.fn(() => {
      throw new Error('layout relayout accessor invoked');
    });
    const fixedLayout = copyAsNonEnumerable(
      layoutRequestFor(initialDesign) as unknown as Row,
      ['presentation', 'relayout'],
    );
    Object.defineProperties(fixedLayout, {
      presentation: { enumerable: true, get: layoutPresentationGetter },
      relayout: { enumerable: true, get: layoutRelayoutGetter },
    });

    const navigationBase = navigationRequestFor(initialDesign);
    const selection = copyAsNonEnumerable(navigationBase.selection as unknown as Row);
    const navigationGetter = vi.fn(() => {
      throw new Error('navigation accessor invoked');
    });
    const fixedNavigation = copyAsNonEnumerable(
      navigationBase as unknown as Row,
      ['selection', 'navigation'],
    );
    Object.defineProperties(fixedNavigation, {
      selection: { enumerable: false, value: selection },
      navigation: { enumerable: true, get: navigationGetter },
    });

    const facade = createWorkflowDesignerFacade({
      initialDesign,
      topology: topology(initialDesign),
      layoutRequest: fixedLayout as unknown as InitialLayoutRequest,
      navigationRequest: fixedNavigation as unknown as WorkflowNavigationRequest,
      handlers: defineWorkflowInteractionHandlers({}),
      capabilities: capabilities(),
    });
    const target = { kind: 'node' as const, workflowPath: ['root'], id: 'node-a' };

    expect(facade.relayout().status).toBe('layout');
    expect((facade.focus(target).accessibility.items)).toContainEqual(
      expect.objectContaining({ identity: target, focused: true }),
    );
    expect(facade.navigate({ command: 'next', current: target }).status).toBe('computed');
    expect(layoutPresentationGetter).not.toHaveBeenCalled();
    expect(layoutRelayoutGetter).not.toHaveBeenCalled();
    expect(navigationGetter).not.toHaveBeenCalled();
    facade.dispose();
  });

  it('keeps admitted focus results immutable and observes later fixed-request mutations', () => {
    const initialDesign = design();
    const request = navigationRequestFor(initialDesign);
    Object.freeze(request.scene.nodes);
    Object.freeze(request.scene);
    const facade = createWorkflowDesignerFacade({
      initialDesign, topology: topology(initialDesign),
      layoutRequest: layoutRequestFor(initialDesign), navigationRequest: request,
      handlers: defineWorkflowInteractionHandlers({}), capabilities: capabilities(),
    });
    const firstTarget = { kind: 'node' as const, workflowPath: ['root'], id: 'node-a' };
    const secondTarget = { kind: 'node' as const, workflowPath: ['root'], id: 'node-b' };
    const before = facade.getCurrentDesign();
    const first = facade.focus(firstTarget);
    const second = facade.focus(secondTarget);
    expect(first.accessibility.items.find(item => item.identity.id === 'node-a')?.focused).toBe(true);
    expect(second.accessibility.items.find(item => item.identity.id === 'node-a')?.focused).toBe(false);
    expect(second.accessibility.items.find(item => item.identity.id === 'node-b')?.focused).toBe(true);
    expect(first.focus?.identity).toEqual(firstTarget);
    expect(second.focus).toMatchObject({
      identity: secondTarget,
      accessibleName: 'Step node-b',
      kind: 'node',
      position: 2,
      count: 2,
      wrapped: false,
    });
    expect(facade.getCurrentDesign()).toBe(before);
    const node = request.scene.nodes.find(item => item.id === 'node-b')!;
    Object.defineProperty(node, 'accessibleName', { configurable: true, enumerable: true, writable: true, value: 'Renamed accessible node' });
    expect(facade.focus(secondTarget).accessibility.items.find(item => item.identity.id === 'node-b')?.accessibleName).toBe('Renamed accessible node');
    expect(second.accessibility.items.find(item => item.identity.id === 'node-b')?.accessibleName).toBe('Step node-b');
    const inaccessible = vi.fn(() => { throw new Error('Caller getter must not execute'); });
    Object.defineProperty(node, 'accessibleName', { configurable: true, enumerable: true, get: inaccessible });
    expect(() => facade.focus(secondTarget)).toThrow();
    expect(inaccessible).not.toHaveBeenCalled();
    Object.defineProperty(node, 'accessibleName', { configurable: true, enumerable: true, writable: true, value: 'Restored accessible node' });
    expect(facade.focus(secondTarget).accessibility.items.find(item => item.identity.id === 'node-b')?.accessibleName).toBe('Restored accessible node');
    const missing = facade.focus({ ...firstTarget, id: 'missing' });
    expect(missing.diagnostics).toContainEqual(expect.objectContaining({ code: 'NAVIGATION_SELECTION_FOCUS_NOT_FOUND' }));
    expect(facade.focus(firstTarget).diagnostics).not.toContainEqual(expect.objectContaining({ code: 'NAVIGATION_SELECTION_FOCUS_NOT_FOUND' }));
    facade.dispose();
  });

  it('keeps the exact design when focus or navigation rejects malformed input', () => {
    const { facade, navigationRequest } = createHarness();
    const prior = facade.getCurrentDesign();

    expect(() => facade.focus({
      kind: 'node',
      workflowPath: ['root'],
      id: '',
    })).toThrow();
    expect(facade.getCurrentDesign()).toBe(prior);

    expect(() => facade.navigate({
      command: 'sideways',
      current: { kind: 'node', workflowPath: ['root'], id: 'node-a' },
    } as never)).toThrow();
    expect(facade.getCurrentDesign()).toBe(prior);
    expect(navigationRequest).toHaveBeenCalledTimes(2);
    facade.dispose();
  });

  it('derives availability without implicit callback dispatch', () => {
    const callbacks = interactionCallbacks();
    const handlers = defineWorkflowInteractionHandlers(callbacks);
    const editCapabilities = capabilities();
    const expected = deriveWorkflowInteractionAvailability(handlers, editCapabilities);
    const { facade } = createHarness({ handlers, capabilities: editCapabilities });
    editCapabilities.moveNode = false;
    editCapabilities.resizeNode = false;

    expect(facade.getInteractionAvailability()).toEqual(expected);
    facade.applyDesign(facade.getCurrentDesign());
    facade.resetDesign();
    facade.relayout();
    facade.focus({ kind: 'node', workflowPath: ['root'], id: 'node-a' });
    facade.navigate({
      command: 'next',
      current: { kind: 'node', workflowPath: ['root'], id: 'node-a' },
    });
    facade.dispose();

    for (const callback of Object.values(callbacks)) expect(callback).not.toHaveBeenCalled();
  });

  it('disposes idempotently and rejects every other method before delegated work', () => {
    const callbacks = interactionCallbacks();
    const { facade, layoutRequest, navigationRequest } = createHarness({
      handlers: defineWorkflowInteractionHandlers(callbacks),
    });
    const validDesign = facade.getCurrentDesign();
    const target = { kind: 'node' as const, workflowPath: ['root'], id: 'node-a' };

    expect(facade.dispose()).toBeUndefined();
    expect(facade.dispose()).toBeUndefined();

    const operations: readonly (readonly [string, () => unknown])[] = [
      ['getCurrentDesign', () => facade.getCurrentDesign()],
      ['applyDesign', () => facade.applyDesign(validDesign)],
      ['resetDesign', () => facade.resetDesign()],
      ['relayout', () => facade.relayout()],
      ['focus', () => facade.focus(target)],
      ['navigate', () => facade.navigate({ command: 'next', current: target })],
      ['getInteractionAvailability', () => facade.getInteractionAvailability()],
    ];
    for (const [name, operation] of operations) {
      const error = captureThrown(operation);
      expect(error, name).toBeInstanceOf(WorkflowDesignerDisposedError);
    }

    expect(layoutRequest).not.toHaveBeenCalled();
    expect(navigationRequest).not.toHaveBeenCalled();
    for (const callback of Object.values(callbacks)) expect(callback).not.toHaveBeenCalled();
  });
});

describe('private renderer design commits', () => {
  it('merges scoped geometry, ignores stale identities and detaches foreign mutable entries', () => {
    const leftPath = ['root', 'left'];
    const rightPath = ['root', 'right'];
    const leftKey = JSON.stringify(['node', leftPath, 'task']);
    const rightKey = JSON.stringify(['node', rightPath, 'task']);
    const stalePath = ['root', 'missing'];
    const staleKey = JSON.stringify(['node', stalePath, 'task']);
    const initialDesign = defineWorkflowDesign({
      ...design(),
      nodes: {
        ...design().nodes,
        task: { workflowPath: leftPath, nodeId: 'task', position: { x: 10, y: 20 } },
        [rightKey]: { workflowPath: rightPath, nodeId: 'task', position: { x: 30, y: 40 } },
      },
      viewport: { x: 5, y: 6, width: 800, height: 600, scale: 2 },
      extensions: { host: { theme: 'dark' } },
    });
    const { facade } = createHarness({ initialDesign });
    const prior = facade.getCurrentDesign();
    const owned = defineWorkflowDesign({
      schemaVersion: 1,
      workflowPath: ['root'],
      nodes: {
        [leftKey]: {
          workflowPath: leftPath,
          nodeId: 'task',
          position: { x: 110, y: 220 },
          size: { width: 300, height: 140 },
        },
      },
      edges: {},
    });
    const foreign = {
      workflowPath: ['root'],
      nodeId: 'node-a',
      position: { x: 123, y: 456 },
      size: { width: 210, height: 95 },
      style: { metadata: { color: 'green' } },
    };
    const result = applyRendererWorkflowDesign(facade, {
      ...owned,
      nodes: {
        ...owned.nodes,
        'node-a': foreign,
        [staleKey]: { workflowPath: stalePath, nodeId: 'task', position: { x: 999, y: 999 } },
      },
    });
    expect(result.applied).toEqual({ nodes: 2, edges: 0, workflows: 0 });
    expect(result.ignored).toEqual({ nodes: 1, edges: 0, workflows: 0 });
    expect(result.diagnostics).toEqual([{
      code: 'WORKFLOW_DESIGN_STALE_IDENTITY',
      kind: 'node',
      workflowPath: stalePath,
      identity: 'task',
      path: `$["nodes"][${JSON.stringify(staleKey)}]`,
    }]);
    expect(result.design.nodes[leftKey]).toBe(owned.nodes[leftKey]);
    expect(result.design.nodes[leftKey]).toMatchObject({
      position: { x: 110, y: 220 },
      size: { width: 300, height: 140 },
    });
    expect(result.design.nodes.task).toBeUndefined();
    expect(result.design.nodes[rightKey]).toBe(prior.nodes[rightKey]);
    expect(result.design.nodes['node-b']).toBe(prior.nodes['node-b']);
    expect(result.design.edges).toBe(prior.edges);
    expect(result.design.workflows).toBe(prior.workflows);
    expect(result.design.viewport).toBe(prior.viewport);
    expect(result.design.extensions).toBe(prior.extensions);
    foreign.workflowPath[0] = 'changed';
    foreign.position.x = 900;
    foreign.size.width = 1;
    foreign.style.metadata.color = 'red';
    expect(result.design.nodes['node-a']).toEqual({
      workflowPath: ['root'],
      nodeId: 'node-a',
      position: { x: 123, y: 456 },
      size: { width: 210, height: 95 },
      style: { metadata: { color: 'green' } },
    });
    expect(facade.getCurrentDesign()).toBe(result.design);
    expect(defineWorkflowDesign(result.design)).toEqual(result.design);
    facade.dispose();
  });

  it('retains omitted metadata even when an internal replacement covers every topology entry', () => {
    const initial = defineWorkflowDesign({
      ...design(),
      viewport: { x: 5, y: 6, width: 800, height: 600, scale: 2 },
      extensions: { host: { theme: 'dark' } },
    });
    const { facade } = createHarness({ initialDesign: initial });
    const incoming = design();
    const result = applyRendererWorkflowDesign(facade, incoming);
    expect(result.design.nodes).toEqual(incoming.nodes);
    expect(result.design.edges).toEqual(incoming.edges);
    expect(result.design.workflows).toEqual(incoming.workflows);
    expect(result.design.viewport).toEqual(initial.viewport);
    expect(result.design.extensions).toEqual(initial.extensions);
    expect(defineWorkflowDesign(result.design)).toEqual(result.design);
    const replacement = defineWorkflowDesign({
      ...incoming,
      viewport: { x: 0, y: 0, width: 400, height: 300, scale: 1 },
      extensions: { host: { theme: 'light' } },
    });
    const replaced = applyRendererWorkflowDesign(facade, replacement);
    expect(replaced.design.viewport).toEqual(replacement.viewport);
    expect(replaced.design.extensions).toEqual(replacement.extensions);
    expect(replaced.applied).toEqual({ nodes: 2, edges: 1, workflows: 1 });
    expect(replaced.ignored).toEqual({ nodes: 0, edges: 0, workflows: 0 });
    expect(facade.getCurrentDesign()).toBe(replaced.design);
    facade.dispose();
  });

  it('keeps public applyDesign detached even for factory-normalized inputs', () => {
    const { facade } = createHarness();
    const incoming = design();
    const result = facade.applyDesign(incoming);
    expect(result.design).toEqual(incoming);
    expect(result.design.nodes['node-a']).not.toBe(incoming.nodes['node-a']);
    expect(result.design.nodes['node-a']?.position).not.toBe(incoming.nodes['node-a']?.position);
    expect(result.design.nodes['node-a']?.style).not.toBe(incoming.nodes['node-a']?.style);
    expect(result.design.edges['route-a-b']).not.toBe(incoming.edges['route-a-b']);
    facade.dispose();
  });

  it('recognizes copied factory methods but detaches through unregistered wrappers and proxies', () => {
    const { facade } = createHarness();
    const incoming = defineWorkflowDesign({
      schemaVersion: 1,
      workflowPath: ['root'],
      nodes: {
        'node-a': {
          workflowPath: ['root'],
          nodeId: 'node-a',
          position: { x: 42, y: 84 },
          size: { width: 321, height: 123 },
        },
      },
      edges: {},
    });
    const copied = { ...facade };
    expect(applyRendererWorkflowDesign(copied, incoming).design.nodes['node-a'])
      .toBe(incoming.nodes['node-a']);
    const wrapped = {
      ...facade,
      applyDesign(this: WorkflowDesignerFacade, input: unknown) {
        expect(this).toBe(wrapped);
        return facade.applyDesign(input);
      },
    };
    for (const designer of [wrapped, { ...facade, applyDesign: new Proxy(facade.applyDesign, {}) }]) {
      const result = applyRendererWorkflowDesign(designer, incoming);
      expect(result.design.nodes['node-a']).toEqual(incoming.nodes['node-a']);
      expect(result.design.nodes['node-a']).not.toBe(incoming.nodes['node-a']);
      expect(result.design.nodes['node-b']?.position).toEqual({ x: 990, y: 510 });
      expect(result.applied).toEqual({ nodes: 1, edges: 0, workflows: 0 });
    }
    facade.dispose();
  });

  it('reads custom getter methods once and preserves their receiver without using an overridden call', () => {
    const { facade } = createHarness();
    let reads = 0;
    const customApply = function (this: WorkflowDesignerFacade, input: unknown) {
      const current = this.getCurrentDesign();
      const incoming = defineWorkflowDesign(input);
      return facade.applyDesign({
        ...incoming,
        nodes: {
          ...incoming.nodes,
          'node-a': {
            ...incoming.nodes['node-a'],
            position: {
              x: current.nodes['node-a']!.position!.x + incoming.nodes['node-a']!.position!.x,
              y: current.nodes['node-a']!.position!.y + incoming.nodes['node-a']!.position!.y,
            },
          },
        },
      });
    };
    Object.defineProperty(customApply, 'call', {
      value: () => { throw new Error('An overridden call must not participate in dispatch'); },
    });
    const custom = {
      ...facade,
      getCurrentDesign: () => defineWorkflowDesign({
        ...design(),
        nodes: {
          ...design().nodes,
          'node-a': { workflowPath: ['root'], nodeId: 'node-a', position: { x: 10, y: 20 } },
        },
      }),
      get applyDesign() {
        reads += 1;
        if (reads !== 1) throw new Error('applyDesign was read twice');
        return customApply;
      },
    };
    const result = applyRendererWorkflowDesign(custom, {
      schemaVersion: 1,
      workflowPath: ['root'],
      nodes: {
        'node-a': {
          workflowPath: ['root'],
          nodeId: 'node-a',
          position: { x: 3, y: 4 },
          size: { width: 260, height: 130 },
        },
      },
      edges: {},
    });
    expect(reads).toBe(1);
    expect(result.design.nodes['node-a']).toMatchObject({
      position: { x: 13, y: 24 },
      size: { width: 260, height: 130 },
    });
    expect(result.design.nodes['node-b']?.position).toEqual({ x: 990, y: 510 });
    expect(result.applied).toEqual({ nodes: 1, edges: 0, workflows: 0 });
    expect(facade.getCurrentDesign()).toBe(result.design);
    facade.dispose();
  });

  it('rejects disposed registered commits before inspecting hostile input', () => {
    const { facade } = createHarness();
    const copied = { ...facade };
    let inspections = 0;
    const hostile = new Proxy({
      get schemaVersion() {
        inspections += 1;
        throw new Error('Input getter must not run');
      },
    }, {
      getOwnPropertyDescriptor() {
        inspections += 1;
        throw new Error('Input descriptors must not be inspected');
      },
      ownKeys() {
        inspections += 1;
        throw new Error('Input keys must not be inspected');
      },
    });
    facade.dispose();
    for (const operation of [
      () => facade.applyDesign(hostile),
      () => applyRendererWorkflowDesign(facade, hostile),
      () => applyRendererWorkflowDesign(copied, hostile),
    ]) {
      const error = captureThrown(operation);
      expect(error).toBeInstanceOf(WorkflowDesignerDisposedError);
      expect((error as Error).message).toBe('Workflow designer facade has been disposed.');
    }
    expect(inspections).toBe(0);
  });
});
