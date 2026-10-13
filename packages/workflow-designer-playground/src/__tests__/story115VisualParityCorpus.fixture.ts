import {
  compile,
  defineWorkflowDesign,
  type DesignerThemeStyleRegion,
  type WorkflowDefinition,
  type WorkflowRendererScene,
  type WorkflowStep,
} from '@beehexa/workflow-designer-core';

export type Story115Style = Readonly<Record<string, unknown>>;
export type Story115Styles = Readonly<Record<string, Story115Style>>;
export interface Story115Step extends WorkflowStep { readonly name: string }
export type Story115CorpusCase =
  | 'story-1.15/projecting-node-regions'
  | 'story-1.15/projecting-connection-regions';

export const STORY_115_VISUAL_CORPUS_REVISION = 'story-1.15-corrected-all-regions' as const;
export const STORY_115_VISUAL_CORPUS_CASES: readonly Story115CorpusCase[] = Object.freeze([
  'story-1.15/projecting-node-regions',
  'story-1.15/projecting-connection-regions',
]);

export const story115RegionStyles = Object.freeze({
  canvas: { initial: { backgroundColor: '#f59e0b' }, changed: { backgroundColor: '#123456' } },
  canvasGrid: { initial: { borderWidth: 3 }, changed: { borderWidth: 5 } },
  node: { initial: { backgroundColor: '#f59e0b' }, changed: { backgroundColor: '#123456' } },
  nodeLeadingIcon: { initial: { color: '#123456' }, changed: { color: '#654321' } },
  nodeEyebrow: { initial: { color: '#123456' }, changed: { color: '#654321' } },
  nodeTitle: { initial: { color: '#123456' }, changed: { color: '#654321' } },
  nodeBody: { initial: { color: '#123456' }, changed: { color: '#654321' } },
  nodeTrailingIcon: { initial: { color: '#123456' }, changed: { color: '#654321' } },
  nodeBadge: { initial: { color: '#123456' }, changed: { color: '#654321' } },
  nodePort: {
    initial: { opacity: 0.35, shadowColor: '#102030', shadowBlur: 5, shadowOffsetX: 2, shadowOffsetY: -3 },
    changed: { opacity: 0.65, shadowColor: '#405060', shadowBlur: 7, shadowOffsetX: -4, shadowOffsetY: 6 },
  },
  nodeResizeHandle: { initial: { backgroundColor: '#f59e0b' }, changed: { backgroundColor: '#123456' } },
  connection: { initial: { strokeLineCap: 'round' }, changed: { strokeLineCap: 'square' } },
  connectionLabel: { initial: { color: '#123456' }, changed: { color: '#654321' } },
  connectionMarker: {
    initial: { color: '#ef4444', strokeColor: '#10b981', strokeWidth: 5, opacity: 0.35 },
    changed: { color: '#a855f7', strokeColor: '#f59e0b', strokeWidth: 3, opacity: 0.65 },
  },
  selection: { initial: { borderColor: '#123456' }, changed: { borderColor: '#654321' } },
  focus: { initial: { borderColor: '#123456' }, changed: { borderColor: '#654321' } },
  diagnosticError: {
    initial: { borderColor: '#123456', backgroundColor: '#234567', color: '#345678', strokeWidth: 7 },
    changed: { borderColor: '#456789', backgroundColor: '#56789a', color: '#6789ab', strokeWidth: 3 },
  },
} satisfies Readonly<Record<string, Readonly<{ initial: Story115Style; changed: Story115Style }>>>);

export const story115VisualWorkflow = Object.freeze({
  id: 'regions-115',
  name: 'Rendered region corpus',
  steps: Object.freeze([
    Object.freeze({ id: 'first', rootStep: true, name: 'First', next: Object.freeze({ if: '{{ approved }}', then: 'second', else: 'other-target' }) }),
    Object.freeze({ id: 'second', name: 'Second', next: 'absent' }),
    Object.freeze({ id: 'other-target', name: 'Rejected' }),
  ]),
}) as unknown as WorkflowDefinition<Story115Step>;

export const story115VisualDesign = defineWorkflowDesign({
  schemaVersion: 1,
  workflowPath: [story115VisualWorkflow.id],
  nodes: {
    first: { workflowPath: [story115VisualWorkflow.id], nodeId: 'first', position: { x: 80, y: 100 } },
    second: { workflowPath: [story115VisualWorkflow.id], nodeId: 'second', position: { x: 500, y: 180 } },
    'other-target': { workflowPath: [story115VisualWorkflow.id], nodeId: 'other-target', position: { x: 500, y: 420 } },
  },
  edges: {},
});

export const story115ProfileFor = (styles: Story115Styles = {}) => ({
  schemaVersion: 1,
  metadata: { id: 'regions-115', name: 'Rendered region corpus' },
  activeThemeId: 'regions-test',
  themes: { 'regions-test': { parentId: 'light', tokens: {}, styles } },
  tokens: {},
  fallbackContentKey: 'regions.card',
  shapes: {
    default: { geometry: 'rectangle', sizing: { mode: 'resizable', initialWidth: 260, initialHeight: 96 } },
    unknown: { geometry: 'rectangle', sizing: { mode: 'fixed', width: 260, height: 96 } },
  },
  nodeRules: [],
  connectivityRules: [],
  canvas: {},
  sampleWorkflows: [],
});

const registrations = [{
  hostId: 'regions-115',
  routeId: 'regions-115',
  protocolVersion: 1,
  adapter: { id: 'regions-115', protocolVersion: 1, capabilities: [] },
}] as const;

const compileScene = async (styles: Story115Styles): Promise<WorkflowRendererScene<Story115Step>> => {
  const result = await compile({
    profile: story115ProfileFor(styles),
    workflow: story115VisualWorkflow,
    design: story115VisualDesign,
    registrations,
  });
  if (!result.ok) throw new Error(`Story 1.15 visual corpus compilation failed: ${JSON.stringify(result.diagnostics)}`);
  return result.scene;
};

const withSelection = (
  scene: WorkflowRendererScene<Story115Step>,
  region: DesignerThemeStyleRegion | 'all-node' | 'all-connection',
  target: 'node' | 'route',
): WorkflowRendererScene<Story115Step> => {
  const entities = target === 'node' ? scene.nodes : scene.routes;
  const selectedEntity = target === 'node' ? scene.nodes.find(node => node.id === 'first')! : scene.routes[0]!;
  const aggregate = region === 'all-node' || region === 'all-connection';
  const focusedEntity = aggregate ? entities.find(entity => entity.id !== selectedEntity.id)! : selectedEntity;
  const selectionIdentity = { kind: target, workflowPath: selectedEntity.workflowPath, id: selectedEntity.id } as const;
  const focusIdentity = { kind: target, workflowPath: focusedEntity.workflowPath, id: focusedEntity.id } as const;
  const selectionActive = region === 'selection' || aggregate;
  const focusActive = region === 'focus' || aggregate;
  return {
    ...scene,
    selection: {
      nodes: selectionActive && target === 'node' ? [selectionIdentity] : [],
      routes: selectionActive && target === 'route' ? [selectionIdentity] : [],
      ...(focusActive ? { focus: focusIdentity } : {}),
    },
  };
};

export const createStory115RegionScene = async (
  region: DesignerThemeStyleRegion,
  authored: 'omitted' | 'initial' | 'changed',
  target: 'node' | 'route',
): Promise<WorkflowRendererScene<Story115Step>> => {
  const row = story115RegionStyles[region as keyof typeof story115RegionStyles];
  if (!row) throw new Error(`Missing Story 1.15 visual style for ${region}`);
  const styles: Story115Styles = authored === 'omitted' ? {} : { [region]: row[authored] };
  return withSelection(await compileScene(styles), region, target);
};

const nodeRegions = [
  'canvas', 'canvasGrid', 'node', 'nodeLeadingIcon', 'nodeEyebrow', 'nodeTitle', 'nodeBody',
  'nodeTrailingIcon', 'nodeBadge', 'nodePort', 'nodeResizeHandle', 'selection', 'focus',
] as const;
const connectionRegions = ['connection', 'connectionLabel', 'connectionMarker', 'diagnosticError', 'selection', 'focus'] as const;

export const createStory115VisualScene = async (corpusCase: Story115CorpusCase): Promise<WorkflowRendererScene<Story115Step>> => {
  const regions = corpusCase === 'story-1.15/projecting-node-regions' ? nodeRegions : connectionRegions;
  const styles = Object.fromEntries(regions.map(region => [region, story115RegionStyles[region].initial]));
  const target = corpusCase === 'story-1.15/projecting-node-regions' ? 'node' : 'route';
  return withSelection(await compileScene(styles), target === 'node' ? 'all-node' : 'all-connection', target);
};

export const story115VisualCorpusDescriptor = Object.freeze({
  schemaVersion: 1,
  revision: STORY_115_VISUAL_CORPUS_REVISION,
  cases: STORY_115_VISUAL_CORPUS_CASES,
  workflow: story115VisualWorkflow,
  design: story115VisualDesign,
  nodeRegions,
  connectionRegions,
  aggregateStateTargets: Object.freeze({ selection: 'first-entity', focus: 'second-entity' }),
  styles: story115RegionStyles,
});
