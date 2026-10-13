import type { WorkflowDefinition, WorkflowDesign, WorkflowStep, WorkflowRoutingRoute } from '../../packages/workflow-designer-model/src/index.js';
import type { WorkflowRendererScene } from '../../packages/workflow-designer-core/src/index.js';

export type PipelineTier = 'T1' | 'T2' | 'T3';
export interface PipelineStep extends WorkflowStep { readonly name: string }
export interface FixtureNode { readonly path: readonly string[]; readonly id: string; readonly source: PipelineStep }
export interface FixtureRoute { readonly path: readonly string[]; readonly id: string; readonly source: PipelineStep; readonly target: string; readonly role: 'true' | 'false' }
export interface PipelineFixture {
  readonly tier: PipelineTier;
  readonly workflow: WorkflowDefinition<PipelineStep>;
  readonly design: WorkflowDesign;
  readonly profileV0: Readonly<Record<string, unknown>>;
  readonly nodes: readonly FixtureNode[];
  readonly routes: readonly FixtureRoute[];
  readonly counts: { readonly nodes: number; readonly routes: number; readonly depth: number; readonly workflows: number };
}
export const PIPELINE_TIERS = { T1: { nodes: 100, routes: 200, depth: 4 }, T2: { nodes: 500, routes: 1000, depth: 8 }, T3: { nodes: 2000, routes: 4000, depth: 12 } } as const;
export const fixtureIdentity = (path: readonly string[], id: string): string => JSON.stringify([path, id]);

/** A recursive spine with a sibling at every level, not a flat path-labelled graph. */
export function createPipelineFixture(tier: PipelineTier): PipelineFixture {
  const capacity = PIPELINE_TIERS[tier];
  const scopeCount = capacity.depth * 2 - 1;
  const nodes: FixtureNode[] = [];
  const routes: FixtureRoute[] = [];
  let scopeIndex = 0;
  const build = (level: number, parent: readonly string[], spine: boolean): WorkflowDefinition<PipelineStep> => {
    const index = scopeIndex++;
    const id = index === 0 ? `pipeline-${tier}` : `scope-${index}`;
    const path = [...parent, id];
    const count = Math.floor(capacity.nodes / scopeCount) + (index < capacity.nodes % scopeCount ? 1 : 0);
    const steps: PipelineStep[] = Array.from({ length: count }, (_, i) => ({
      id: `node-${i}`, name: `${tier} ${index}:${i}`, type: 'task', rootStep: i === 0,
      next: { if: 'qa-condition', then: `node-${(i + 1) % count}`, else: `node-${(i + 2) % count}` },
    }));
    for (let i = 0; i < count; i += 1) {
      const source = steps[i]!;
      nodes.push({ path, id: source.id!, source });
      for (const [arm, offset, role] of [['then', 1, 'true'], ['else', 2, 'false']] as const) {
        const target = `node-${(i + offset) % count}`;
        routes.push({ path, id: JSON.stringify([path, source.id, 'next', ['next', arm], target]), source, target, role });
      }
    }
    const subWorkflows = spine && level < capacity.depth
      ? [build(level + 1, path, true), build(level + 1, path, false)] : [];
    return { id, name: `${tier} recursive scope ${index}`, steps, subWorkflows };
  };
  const workflow = build(1, [], true);
  const design: WorkflowDesign = {
    schemaVersion: 1, workflowPath: [workflow.id!],
    nodes: Object.fromEntries(nodes.map(node => [JSON.stringify(['node', node.path, node.id]), { workflowPath: node.path, nodeId: node.id }])),
    edges: Object.fromEntries(routes.map(route => [route.id, { workflowPath: route.path, edgeId: route.id }])),
  };
  const shape = { geometry: 'rectangle', sizing: { mode: 'fixed', width: 180, height: 88 } };
  const profileV0 = {
    schemaVersion: 0, id: 'pipeline-envelope', name: 'Pipeline envelope', activeThemeId: 'qa-child',
    themes: { 'qa-parent': { parentId: 'light', tokens: { 'node.radius': 12 } }, 'qa-child': { parentId: 'qa-parent', tokens: { 'node.title.text': '#202020' } } },
    tokens: {}, shapes: { default: shape, unknown: shape, task: shape },
    nodeRules: [{ id: 'qa-task', enabled: true, priority: 1, matcher: { type: 'task' }, result: { shapeId: 'task' } }],
    connectivityRules: [], canvas: {}, sampleWorkflows: [],
  };
  const result = { tier, workflow, design, profileV0, nodes, routes, counts: { ...capacity, workflows: scopeCount } };
  assertFixtureTree(result);
  return result;
}

export function assertFixtureTree(fixture: PipelineFixture): void {
  const pending = [{ workflow: fixture.workflow, path: [] as readonly string[] }];
  const actual = new Map<string, PipelineStep>();
  let depth = 0;
  let scopes = 0;
  while (pending.length) {
    const frame = pending.pop()!;
    const path = [...frame.path, frame.workflow.id!];
    scopes += 1;
    depth = Math.max(depth, path.length);
    for (const step of frame.workflow.steps) {
      const key = fixtureIdentity(path, step.id!);
      if (actual.has(key)) throw new Error(`Fixture identity collision ${key}`);
      actual.set(key, step);
    }
    for (const child of frame.workflow.subWorkflows ?? []) pending.push({ workflow: child, path });
  }
  if (actual.size !== fixture.counts.nodes || depth !== fixture.counts.depth || scopes !== fixture.counts.workflows || fixture.routes.length !== fixture.counts.routes) throw new Error(`Wrong recursive ${fixture.tier} capacities`);
  for (const node of fixture.nodes) if (actual.get(fixtureIdentity(node.path, node.id)) !== node.source) throw new Error('Fixture source identity lost');
  const routeIds = new Set<string>();
  for (const route of fixture.routes) {
    if (routeIds.has(route.id) || !actual.has(fixtureIdentity(route.path, route.target))) throw new Error('Fixture route collision or missing target');
    routeIds.add(route.id);
  }
}

export function assertFixtureRouting(fixture: PipelineFixture, actual: readonly WorkflowRoutingRoute<PipelineStep>[]): void {
  if (actual.length !== fixture.counts.routes) throw new Error(`${fixture.tier} route count mismatch: ${actual.length}`);
  const expected = new Map(fixture.routes.map(route => [route.id, route]));
  const seen = new Set<string>();
  for (const route of actual) {
    const oracle = expected.get(route.id);
    if (!oracle || seen.has(route.id) || route.sourceStep !== oracle.source || route.targetIdentity !== oracle.target || route.role !== oracle.role || JSON.stringify(route.workflowPath) !== JSON.stringify(oracle.path)) throw new Error(`Routing semantic mismatch ${route.id}`);
    seen.add(route.id);
  }
}

export function assertFixtureScene(fixture: PipelineFixture, scene: WorkflowRendererScene<PipelineStep>): void {
  if (scene.nodes.length !== fixture.counts.nodes || scene.routes.length !== fixture.counts.routes) throw new Error(`${fixture.tier} scene lost nodes/routes (${scene.nodes.length}/${scene.routes.length})`);
  const expected = new Map(fixture.nodes.map(node => [fixtureIdentity(node.path, node.id), node]));
  const seen = new Set<string>();
  const nodesByIdentity = new Map(scene.nodes.map(node => [fixtureIdentity(node.workflowPath, node.id), node]));
  for (const node of scene.nodes) {
    const key = fixtureIdentity(node.workflowPath, node.id);
    const oracle = expected.get(key);
    if (!oracle || seen.has(key) || node.sourceStep !== oracle.source || node.classification.shapeId !== 'task' || !Object.values(node.bounds).every(Number.isFinite)) throw new Error(`Scene semantic mismatch ${key}`);
    seen.add(key);
    for (const port of node.ports) {
      const { x, y, width, height } = node.bounds;
      const expectedX = port.side === 'left' ? x : port.side === 'right' ? x + width : x + port.offset * width;
      const expectedY = port.side === 'top' ? y : port.side === 'bottom' ? y + height : y + port.offset * height;
      if (!Number.isFinite(port.offset) || port.offset < 0 || port.offset > 1
        || !Number.isFinite(port.point.x) || !Number.isFinite(port.point.y)
        || Math.abs(port.point.x - expectedX) > 8 * Number.EPSILON * Math.max(1, Math.abs(port.point.x), Math.abs(expectedX))
        || Math.abs(port.point.y - expectedY) > 8 * Number.EPSILON * Math.max(1, Math.abs(port.point.y), Math.abs(expectedY))) throw new Error(`Scene port coordinate mismatch ${key}/${port.id}`);
    }
  }
  for (const route of scene.routes) {
    const source = nodesByIdentity.get(fixtureIdentity(route.source.workflowPath, route.source.id))?.ports.find(port => port.id === route.sourcePortId);
    const target = nodesByIdentity.get(fixtureIdentity(route.target.workflowPath, route.target.id))?.ports.find(port => port.id === route.targetPortId);
    const first = route.points[0];
    const last = route.points.at(-1);
    if (!source || !target || !first || !last || source.point.x !== first.x || source.point.y !== first.y
      || target.point.x !== last.x || target.point.y !== last.y) throw new Error(`Scene route endpoint mismatch ${route.id}`);
  }
  assertFixtureRouting(fixture, scene.routes.map(route => route.sourceRoute));
  if (Math.max(...scene.nodes.map(node => node.workflowPath.length)) !== fixture.counts.depth) throw new Error('Scene recursion depth changed');
}
