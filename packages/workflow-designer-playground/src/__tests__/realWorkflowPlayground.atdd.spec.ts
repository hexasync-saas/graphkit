// @vitest-environment jsdom
/// <reference lib="dom" />

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import {
  createHostDesignStore,
  createMemoryDesignStore,
  defineWorkflowInteractionHandlers,
  encodeWorkflowDesignStorageKey,
  resolveBuiltInDesignerTheme,
} from '@beehexa/workflow-designer-core';
import type {
  DesignStore,
  WorkflowDefinition,
  WorkflowDesign,
  WorkflowEdgeClickInteractionContext,
  WorkflowInteractionHandlers,
  WorkflowNodeClickInteractionContext,
  WorkflowRendererScene,
  ResolvedDesignerTheme,
  WorkflowRoutingResult,
} from '@beehexa/workflow-designer-core';
import { hexasyncSourceAdapter } from './hexasyncSourceAdapter.fixture.js';

type Row = Readonly<Record<string, unknown>>;
type MutableRow = Record<string, unknown>;
type FixtureId =
  | 'legacy-worker'
  | 'dashboard-frontend'
  | 'hexasync-workflows'
  | 'nested-workflows';
type Dialect = 'legacy-worker' | 'dashboard-frontend' | 'hexasync-workflows';

interface RealWorkflowFixture {
  readonly id: FixtureId;
  readonly dialect: Dialect;
  readonly collection?: 'pullers' | 'pushers' | 'connectors' | 'templates';
  readonly metadata?: readonly Row[];
  readonly source: Row;
}

interface InteractionInput {
  readonly handlers: WorkflowInteractionHandlers;
  readonly requests: readonly Readonly<{
    readonly kind: 'nodeClick' | 'edgeClick';
    readonly identity: Readonly<{
      readonly kind: 'node' | 'route';
      readonly workflowPath: readonly string[];
      readonly id: string;
    }>;
  }>[];
}

interface RendererProjection {
  readonly theme: ResolvedDesignerTheme;
  readonly nodes: readonly Row[];
  readonly routes: readonly Row[];
  readonly selection: Row;
  readonly diagnostics: readonly Row[];
  readonly availability: Row;
}

interface FixtureRunResult {
  readonly fixtureId: FixtureId;
  readonly dialect: Dialect;
  readonly workflow: WorkflowDefinition;
  readonly routing: WorkflowRoutingResult;
  readonly layout: Row;
  readonly design: WorkflowDesign;
  readonly scene: WorkflowRendererScene;
  readonly renderers: Readonly<{
    readonly vue: RendererProjection;
    readonly react: RendererProjection;
    readonly vanilla: RendererProjection;
  }>;
  readonly roundTrip: Readonly<{
    readonly serialized: string;
    readonly design: WorkflowDesign;
    readonly diagnostics: readonly Row[];
  }>;
  readonly stores: Readonly<Record<string, Row>>;
  readonly interactions: Readonly<{
    readonly availability: Row;
    readonly results: readonly Row[];
  }>;
  readonly diagnostics: readonly Row[];
}

interface RunWorkflowFixtureOptions {
  readonly theme: ResolvedDesignerTheme;
  readonly sourceAdapter?: typeof hexasyncSourceAdapter;
  readonly design?: unknown;
  readonly interactions?: InteractionInput;
  readonly stores?: Readonly<{
    readonly memory?: DesignStore;
    readonly host?: DesignStore;
  }>;
}

type RunWorkflowFixture = (
  fixture: FixtureId | RealWorkflowFixture,
  options: RunWorkflowFixtureOptions,
) => Promise<FixtureRunResult>;

type PlaygroundPublicApi = Readonly<{
  REAL_WORKFLOW_FIXTURES?: readonly RealWorkflowFixture[];
  runWorkflowFixture?: RunWorkflowFixture;
}>;

const packageRoot = resolve(process.cwd(), 'packages/workflow-designer-playground');
const publicEntry = resolve(packageRoot, 'src/index.ts');
const manifestPath = resolve(packageRoot, 'package.json');
const own = (value: object, key: PropertyKey): boolean =>
  Object.prototype.hasOwnProperty.call(value, key);
const row = (value: unknown): Row => value as Row;
const rows = (value: unknown): readonly Row[] => value as readonly Row[];

// The query suffix intentionally forces a fresh import for the DOM-free module-loading scenario.
const loadApi = async (suffix = ''): Promise<Required<PlaygroundPublicApi>> => {
  const value = await import(
    /* @vite-ignore */ `${pathToFileURL(publicEntry).href}${suffix}`
  ) as unknown as PlaygroundPublicApi;
  expect(value.REAL_WORKFLOW_FIXTURES, 'public real workflow fixture corpus').toEqual(expect.any(Array));
  expect(value.runWorkflowFixture, 'public deterministic fixture runner').toBeTypeOf('function');
  return value as Required<PlaygroundPublicApi>;
};

const LIGHT_THEME = resolveBuiltInDesignerTheme('light');
const runFixture = (
  api: Required<PlaygroundPublicApi>,
  fixture: FixtureId | RealWorkflowFixture,
  options: Omit<RunWorkflowFixtureOptions, 'theme'> = {},
): Promise<FixtureRunResult> => api.runWorkflowFixture(fixture, {
  theme: LIGHT_THEME,
  sourceAdapter: hexasyncSourceAdapter,
  ...options,
});

const fixtureById = (
  api: Required<PlaygroundPublicApi>,
  id: FixtureId,
): RealWorkflowFixture => {
  const fixture = api.REAL_WORKFLOW_FIXTURES.find(candidate => candidate.id === id);
  expect(fixture, `fixture ${id}`).toBeDefined();
  return fixture as RealWorkflowFixture;
};

const walkRecords = (root: unknown): readonly Row[] => {
  const pending: unknown[] = [root];
  const seen = new WeakSet<object>();
  const result: Row[] = [];
  while (pending.length > 0) {
    const value = pending.pop();
    if (value === null || typeof value !== 'object' || seen.has(value)) continue;
    seen.add(value);
    if (Array.isArray(value)) {
      for (let index = value.length - 1; index >= 0; index -= 1) pending.push(value[index]);
      continue;
    }
    const record = value as Row;
    result.push(record);
    for (const child of Object.values(record)) pending.push(child);
  }
  return result;
};

const expectDeepFrozen = (root: unknown): void => {
  const pending: unknown[] = [root];
  const seen = new WeakSet<object>();
  while (pending.length > 0) {
    const value = pending.pop();
    if (value === null || typeof value !== 'object' || seen.has(value)) continue;
    seen.add(value);
    expect(Object.isFrozen(value)).toBe(true);
    if (Array.isArray(value)) {
      for (const child of value) pending.push(child);
    } else {
      for (const child of Object.values(value)) pending.push(child);
    }
  }
};

const rendererLogicalSnapshot = (projection: RendererProjection): Row => ({
  nodes: projection.nodes.map(node => ({
    id: node.id,
    label: node.label,
    ports: rows(node.ports ?? []).map(port => port.id),
    selected: node.selected,
    focused: node.focused,
  })),
  routes: projection.routes.map(route => ({
    id: route.id,
    label: route.label,
    sourcePortId: route.sourcePortId,
    targetPortId: route.targetPortId,
    selected: route.selected,
    focused: route.focused,
  })),
  selection: projection.selection,
  diagnostics: projection.diagnostics,
  availability: projection.availability,
});

const functionPaths = (root: unknown): readonly string[] => {
  const found: string[] = [];
  const pending: Array<Readonly<{ value: unknown; path: string }>> = [{ value: root, path: '$' }];
  const seen = new WeakSet<object>();
  while (pending.length > 0) {
    const current = pending.pop()!;
    if (typeof current.value === 'function') {
      found.push(current.path);
      continue;
    }
    if (current.value === null || typeof current.value !== 'object' || seen.has(current.value)) continue;
    seen.add(current.value);
    for (const key of Reflect.ownKeys(current.value)) {
      if (typeof key !== 'string') continue;
      pending.push({ value: row(current.value)[key], path: `${current.path}.${key}` });
    }
  }
  return found.sort();
};

// Story 6.5 executable acceptance scenarios for the real current-contract consumer.
describe('Story 6.5 — real workflow playground conformance consumer', () => {
  let sharedApi: Required<PlaygroundPublicApi>;

  beforeAll(async () => {
    sharedApi = await loadApi();
  });

  it('exports one deeply immutable corpus using the repository worker, frontend, and hexasync.workflows shapes (AC1)', async () => {
    const api = sharedApi;
    expect(api.REAL_WORKFLOW_FIXTURES.map(fixture => fixture.id)).toEqual([
      'legacy-worker',
      'dashboard-frontend',
      'hexasync-workflows',
      'nested-workflows',
    ]);
  
    const worker = fixtureById(api, 'legacy-worker');
    const frontend = fixtureById(api, 'dashboard-frontend');
    const current = fixtureById(api, 'hexasync-workflows');
    const nested = fixtureById(api, 'nested-workflows');
  
    expect(worker).toMatchObject({ dialect: 'legacy-worker', collection: 'pullers' });
    expect(worker.source).toMatchObject({ id: expect.any(String), pullSteps: expect.any(Array) });
    expect(frontend).toMatchObject({ dialect: 'dashboard-frontend', collection: 'connectors' });
    expect(frontend.source).toEqual(expect.objectContaining({
      id: expect.any(String),
      authorizationSteps: expect.any(Array),
      setupSteps: expect.any(Array),
    }));
    expect(current).toMatchObject({ dialect: 'hexasync-workflows', metadata: expect.any(Array) });
    expect(current.source).toMatchObject({ name: expect.any(String), steps: expect.any(Array) });
    expect(nested).toMatchObject({ dialect: 'hexasync-workflows', metadata: expect.any(Array) });
    expect(rows(nested.source.steps).some(step => Array.isArray(step.steps))).toBe(true);
    expectDeepFrozen(api.REAL_WORKFLOW_FIXTURES);
  });

  it('covers literal next, authored conditions, IF, SWITCH, inline routeKey/routes, failure, and opaque host fields without rewriting the source (AC1)', async () => {
    const api = sharedApi;
    const before = api.REAL_WORKFLOW_FIXTURES.map(fixture => JSON.stringify(fixture.source));
    const workerRecords = walkRecords(fixtureById(api, 'legacy-worker').source);
    const frontendRecords = walkRecords(fixtureById(api, 'dashboard-frontend').source);
    const currentRecords = walkRecords(fixtureById(api, 'hexasync-workflows').source);
    const allRecords = [...workerRecords, ...frontendRecords, ...currentRecords,
      ...walkRecords(fixtureById(api, 'nested-workflows').source)];
  
    expect(workerRecords).toEqual(expect.arrayContaining([
      expect.objectContaining({ next: expect.any(String) }),
      expect.objectContaining({ if: expect.any(String), then: expect.anything(), else: expect.anything() }),
    ]));
    expect(frontendRecords).toEqual(expect.arrayContaining([
      expect.objectContaining({ type: 'IF', metadata: expect.objectContaining({ then: expect.any(String), else: expect.any(String) }) }),
      expect.objectContaining({ type: 'SWITCH', metadata: expect.objectContaining({ cases: expect.any(Object), default: expect.any(String) }) }),
    ]));
    expect(currentRecords).toEqual(expect.arrayContaining([
      expect.objectContaining({ next: expect.objectContaining({ routeKey: expect.any(String), routes: expect.any(Object) }) }),
      expect.objectContaining({ onFailure: expect.any(String) }),
    ]));
    expect(currentRecords.some(candidate => own(candidate, 'true') && own(candidate, 'false'))).toBe(true);
    expect(currentRecords.some(candidate => own(candidate, 'cases'))).toBe(true);
    expect(allRecords.some(candidate => own(candidate, 'customRenderer'))).toBe(true);
  
    await Promise.all(api.REAL_WORKFLOW_FIXTURES.map(fixture => runFixture(api, fixture)));
    expect(api.REAL_WORKFLOW_FIXTURES.map(fixture => JSON.stringify(fixture.source))).toEqual(before);
  });

  it('scopes duplicate local step IDs by workflow path and retains distinct parallel routes and opaque values (AC1, AC2)', async () => {
    const api = sharedApi;
    const fixture = fixtureById(api, 'nested-workflows');
    const result = await runFixture(api, fixture);
    const groups = new Map<string, typeof result.scene.nodes[number][]>();
    for (const node of result.scene.nodes) {
      const source = node.sourceStep;
      const localId = source.id ?? source.key;
      if (localId === undefined) continue;
      const group = groups.get(localId) ?? [];
      group.push(node);
      groups.set(localId, group);
    }
    const duplicated = [...groups.values()].find(group =>
      group.length > 1
      && new Set(group.map(node => JSON.stringify(node.workflowPath))).size > 1);
    expect(duplicated, 'same local ID beneath distinct workflow paths').toBeDefined();
    expect(new Set(duplicated!.map(node => node.id)).size).toBe(duplicated!.length);
  
    const parallelGroups = new Map<string, typeof result.scene.routes[number][]>();
    for (const route of result.scene.routes) {
      const key = JSON.stringify([route.workflowPath, route.source.id, route.target.id]);
      const group = parallelGroups.get(key) ?? [];
      group.push(route);
      parallelGroups.set(key, group);
    }
    const parallel = [...parallelGroups.values()].find(group => group.length > 1);
    expect(parallel, 'parallel authored routes').toBeDefined();
    expect(new Set(parallel!.map(route => route.id)).size).toBe(parallel!.length);
    expect(new Set(parallel!.map(route => route.laneIndex)).size).toBe(parallel!.length);
  
    const opaqueSource = walkRecords(fixture.source).find(candidate => own(candidate, 'customRenderer'))!;
    const projectedOpaque = result.scene.nodes.find(node =>
      own(node.sourceStep, 'customRenderer'))?.sourceStep as Row | undefined;
    expect(projectedOpaque?.customRenderer).toBe(opaqueSource.customRenderer);
  });

  it('runs every fixture through current workflow, routing, layout, design, and shared-scene contracts (AC2)', async () => {
    const api = sharedApi;
    for (const fixture of api.REAL_WORKFLOW_FIXTURES) {
      const result = await runFixture(api, fixture.id);
      expect(result).toMatchObject({ fixtureId: fixture.id, dialect: fixture.dialect });
      expect(result.workflow).toMatchObject({ name: expect.any(String), steps: expect.any(Array) });
      expect(result.routing).toEqual(expect.objectContaining({
        routes: expect.any(Array),
        diagnostics: expect.any(Array),
        readerSelections: expect.any(Array),
      }));
      expect(result.layout).toEqual(expect.objectContaining({ nodes: expect.any(Array) }));
      expect(result.design).toEqual(expect.objectContaining({
        schemaVersion: 1,
        workflowPath: expect.any(Array),
        nodes: expect.any(Object),
        edges: expect.any(Object),
      }));
      expect(result.scene).toEqual(expect.objectContaining({
        nodes: expect.any(Array),
        routes: expect.any(Array),
        selection: expect.any(Object),
        diagnostics: expect.any(Array),
      }));
      expect(functionPaths(result.workflow)).toEqual([]);
      expect(functionPaths(result.routing)).toEqual([]);
      expect(functionPaths(result.layout)).toEqual([]);
      expect(functionPaths(result.design)).toEqual([]);
      expect(functionPaths(result.scene)).toEqual([]);
      expectDeepFrozen(result);
    }
  });

  it('returns stable diagnostics and partial safe output for unsupported or malformed authored routes (AC2, AC5)', async () => {
    const api = sharedApi;
    const fixture = fixtureById(api, 'hexasync-workflows');
    const before = JSON.stringify(fixture.source);
    const first = await runFixture(api, fixture);
    const second = await runFixture(api, fixture);
  
    expect(first.diagnostics.length).toBeGreaterThan(0);
    expect(first.diagnostics).toEqual(second.diagnostics);
    expect(first.diagnostics).toEqual(expect.arrayContaining([
      expect.objectContaining({ code: expect.any(String) }),
    ]));
    expect(first.workflow.steps.length).toBeGreaterThan(0);
    expect(first.scene.nodes.length).toBeGreaterThan(0);
    expect(first.routing.routes.length).toBeGreaterThan(0);
    expect(JSON.stringify(fixture.source)).toBe(before);
  });

  it('keeps Vue, React, and standards-DOM projections logically identical from one controlled scene (AC3)', async () => {
    const api = sharedApi;
    for (const fixture of api.REAL_WORKFLOW_FIXTURES) {
      const result = await runFixture(api, fixture);
      const vue = rendererLogicalSnapshot(result.renderers.vue);
      const react = rendererLogicalSnapshot(result.renderers.react);
      const vanilla = rendererLogicalSnapshot(result.renderers.vanilla);
  
      expect(react).toEqual(vue);
      expect(vanilla).toEqual(vue);
      expect(rows(vue.nodes).map(node => node.id)).toEqual(result.scene.nodes.map(node => node.id));
      expect(rows(vue.routes).map(route => route.id)).toEqual(result.scene.routes.map(route => route.id));
      expect(functionPaths(result.scene)).toEqual([]);
      expect(result.scene.nodes.every(node => !own(node, 'component'))).toBe(true);
      expect(result.scene.routes.every(route => !own(route, 'component'))).toBe(true);
    }
  });

  it('forwards the exact supplied resolved theme through standalone scenes and every projection', async () => {
    const dark = resolveBuiltInDesignerTheme('dark');
    const result = await sharedApi.runWorkflowFixture('hexasync-workflows', {
      theme: dark,
      sourceAdapter: hexasyncSourceAdapter,
    });

    expect(result.scene.theme).toBe(dark);
    expect(result.renderers.react.theme).toBe(dark);
    expect(result.renderers.vue.theme).toBe(dark);
    expect(result.renderers.vanilla.theme).toBe(dark);
  });

  it('round-trips every current WorkflowDesign through JSON and applyDesign without presentation loss (AC4)', async () => {
    const api = sharedApi;
    for (const fixture of api.REAL_WORKFLOW_FIXTURES) {
      const result = await runFixture(api, fixture);
      expect(result.roundTrip.serialized).toBe(JSON.stringify(result.design));
      expect(JSON.parse(result.roundTrip.serialized)).toEqual(result.design);
      expect(result.roundTrip.design).toEqual(result.design);
      expect(result.roundTrip.diagnostics).toEqual([]);
      expect(result.roundTrip.design.nodes).toEqual(result.design.nodes);
      expect(result.roundTrip.design.edges).toEqual(result.design.edges);
      expect(result.roundTrip.design.workflows).toEqual(result.design.workflows);
      expect(result.roundTrip.design.viewport).toEqual(result.design.viewport);
    }

    const baseline = await runFixture(api, 'hexasync-workflows');
    const customized = structuredClone(baseline.design) as unknown as MutableRow;
    const customNodes = customized.nodes as Record<string, MutableRow>;
    const customEdges = customized.edges as Record<string, MutableRow>;
    const nodeId = Object.keys(customNodes)[0]!;
    const edgeId = Object.keys(customEdges)[0]!;
    const node = customNodes[nodeId]!;
    const position = node.position as MutableRow;
    node.position = { x: Number(position.x) + 47, y: Number(position.y) + 29 };
    node.style = { backgroundColor: '#123456' };
    node.contentKey = 'host.custom-node';
    customEdges[edgeId]!.waypoints = [{ x: 333, y: 222 }];
    customEdges[edgeId]!.style = { stroke: '#abcdef' };

    const customizedResult = await runFixture(api, 'hexasync-workflows', { design: customized });
    const sceneNode = customizedResult.scene.nodes.find(candidate => candidate.id === nodeId)!;
    const sceneRoute = customizedResult.scene.routes.find(candidate => candidate.id === edgeId)!;
    expect(sceneNode.bounds).toMatchObject(node.position as object);
    expect(sceneNode).toMatchObject({
      style: node.style,
      content: { delivery: null },
    });
    expect(sceneRoute.points).toContainEqual({ x: 333, y: 222 });
    expect(sceneRoute).toMatchObject({ style: customEdges[edgeId]!.style as object });
  });

  it('ignores stale design identities with deterministic public diagnostics while retaining valid presentation (AC4)', async () => {
    const api = sharedApi;
    const fixture = fixtureById(api, 'nested-workflows');
    const baseline = await runFixture(api, fixture);
    const stale = structuredClone(baseline.design) as unknown as MutableRow;
    const staleNodes = stale.nodes as Record<string, MutableRow>;
    const template = structuredClone(Object.values(staleNodes)[0]!);
    staleNodes['stale-node'] = {
      ...template,
      nodeId: 'stale-node',
      workflowPath: [...baseline.design.workflowPath],
    };
  
    const first = await runFixture(api, fixture, { design: stale });
    const second = await runFixture(api, fixture, { design: structuredClone(stale) });
    expect(first.roundTrip.diagnostics).toContainEqual(expect.objectContaining({
      code: 'WORKFLOW_DESIGN_STALE_IDENTITY',
      kind: 'node',
      identity: 'stale-node',
      workflowPath: baseline.design.workflowPath,
    }));
    expect(first.roundTrip.diagnostics).toEqual(second.roundTrip.diagnostics);
    expect(first.design.nodes).not.toHaveProperty('stale-node');
    expect(first.design.nodes).toEqual(second.design.nodes);
  });

  it('persists only WorkflowDesign through memory and host stores under the canonical workflow-path key (AC4)', async () => {
    const api = sharedApi;
    const memory = createMemoryDesignStore();
    const hostPayloads = new Map<string, unknown>();
    const host = createHostDesignStore({
      load: async key => hostPayloads.get(key),
      save: async (key, design) => { hostPayloads.set(key, design); },
      delete: async key => { hostPayloads.delete(key); },
    });
  
    try {
      const result = await runFixture(api, 'nested-workflows', { stores: { memory, host } });
      const key = encodeWorkflowDesignStorageKey(result.design.workflowPath);
      expect([...hostPayloads.keys()]).toEqual([key]);
      expect(hostPayloads.get(key)).toEqual(result.design);
      expect(await memory.load(result.design.workflowPath)).toEqual(result.design);
      expect(result.stores).toEqual(expect.objectContaining({
        memory: expect.objectContaining({ key }),
        host: expect.objectContaining({ key }),
      }));
  
      const persistedText = JSON.stringify(hostPayloads.get(key));
      expect(persistedText).not.toContain('pullSteps');
      expect(persistedText).not.toContain('authorizationSteps');
      expect(persistedText).not.toContain('setupSteps');
      expect(persistedText).not.toContain('steps');
    } finally {
      await memory.close();
      await host.close();
    }
  });

  it('keeps interactions inert by default and records exact opt-in callback results with original source references (AC5)', async () => {
    const api = sharedApi;
    const fixture = fixtureById(api, 'nested-workflows');
    const baseline = await runFixture(api, fixture);
    const node = baseline.scene.nodes.find(candidate => own(candidate.sourceStep, 'customRenderer'))
      ?? baseline.scene.nodes[0]!;
    const route = baseline.scene.routes[0]!;
    const nodeContexts: WorkflowNodeClickInteractionContext[] = [];
    const edgeContexts: WorkflowEdgeClickInteractionContext[] = [];
    const handlers = defineWorkflowInteractionHandlers({
      nodeClick: (context: WorkflowNodeClickInteractionContext) => {
        nodeContexts.push(context);
        return Object.freeze({ callback: 'nodeClick' });
      },
      edgeClick: (context: WorkflowEdgeClickInteractionContext) => {
        edgeContexts.push(context);
        return Object.freeze({ callback: 'edgeClick' });
      },
    });
    const before = JSON.stringify(fixture.source);
  
    expect(baseline.interactions.results).toEqual([]);
    const result = await runFixture(api, fixture, {
      interactions: {
        handlers,
        requests: [
          { kind: 'nodeClick', identity: { kind: 'node', workflowPath: node.workflowPath, id: node.id } },
          { kind: 'edgeClick', identity: { kind: 'route', workflowPath: route.workflowPath, id: route.id } },
          { kind: 'nodeClick', identity: { kind: 'route', workflowPath: node.workflowPath, id: node.id } },
        ],
      },
    });
  
    expect(result.interactions.results).toEqual([
      { handled: true, value: { callback: 'nodeClick' } },
      { handled: true, value: { callback: 'edgeClick' } },
      { handled: false },
    ]);
    expect(nodeContexts).toHaveLength(1);
    expect(edgeContexts).toHaveLength(1);
    const resultNode = result.scene.nodes.find(candidate => candidate.id === node.id)!;
    const resultRoute = result.scene.routes.find(candidate => candidate.id === route.id)!;
    expect(nodeContexts[0]?.sourceStep).toBe(resultNode.sourceStep);
    expect(edgeContexts[0]?.sourceRoute).toBe(resultRoute.sourceRoute);
    expect(nodeContexts[0]?.sourceWorkflow).toBe(result.workflow);
    expect(edgeContexts[0]?.sourceWorkflow).toBe(result.workflow);
    expect(JSON.stringify(fixture.source)).toBe(before);
  });

  // This case deliberately invalidates the module cache and exercises the full source-module graph. Its timeout
  // covers integration transform/loading under a busy suite; ordinary fixture behavior still uses the default.
  it('imports without DOM or network globals and exposes only the reusable public consumer boundary (AC6)', async () => {
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8')) as Row;
    const dependencies = row(manifest.dependencies);
    const descriptors = new Map<PropertyKey, PropertyDescriptor | undefined>();
    for (const key of ['document', 'window', 'navigator', 'fetch', 'XMLHttpRequest', 'WebSocket'] as const) {
      descriptors.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
      Reflect.deleteProperty(globalThis, key);
    }
    const fetchSpy = vi.fn(() => { throw new Error('Playground import attempted network access'); });
    Object.defineProperty(globalThis, 'fetch', { configurable: true, writable: true, value: fetchSpy });
  
    try {
      vi.resetModules();
      const api = await loadApi(`?domless=${Date.now()}`);
      expect(fetchSpy).not.toHaveBeenCalled();
      expect(api).not.toHaveProperty('createPlaygroundLauncher');
      expect(api).not.toHaveProperty('CANONICAL_PLAYGROUND_FIXTURES');
      expect(dependencies).toEqual(expect.objectContaining({
        '@beehexa/workflow-designer-core': 'workspace:*',
        '@beehexa/workflow-designer-vue': 'workspace:*',
        '@beehexa/workflow-designer-react': 'workspace:*',
        '@beehexa/workflow-designer-vanilla': 'workspace:*',
      }));
      expect(Object.keys(dependencies).some(name =>
        /(?:axios|express|fastify|nestjs|vscode)/i.test(name))).toBe(false);
    } finally {
      for (const [key, descriptor] of descriptors) {
        Reflect.deleteProperty(globalThis, key);
        if (descriptor !== undefined) Object.defineProperty(globalThis, key, descriptor);
      }
    }
  });

  it('returns a deeply frozen byte-for-byte deterministic consumer result without requiring ambient browser state (AC6)', async () => {
    const api = sharedApi;
    for (const fixture of api.REAL_WORKFLOW_FIXTURES) {
      const first = await runFixture(api, fixture.id);
      const second = await runFixture(api, fixture.id);
      expect(JSON.stringify(second)).toBe(JSON.stringify(first));
      expect(second).toEqual(first);
      expectDeepFrozen(first);
      expectDeepFrozen(second);
    }

    const mutableFixture = structuredClone(fixtureById(api, 'legacy-worker'));
    await expect(runFixture(api, mutableFixture)).rejects.toThrow(
      'Real workflow fixture sources must be deeply frozen before they are run.',
    );
    expect(Object.isFrozen(mutableFixture.source)).toBe(false);
    (mutableFixture.source as MutableRow).hostMutationAfterRejectedRun = true;
    expect((mutableFixture.source as MutableRow).hostMutationAfterRejectedRun).toBe(true);
  });
});
