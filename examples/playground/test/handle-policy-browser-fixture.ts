import { createWorkflowCanvas, type WorkflowCanvasHandle, type WorkflowConnection } from '../../../packages/graphkit/src/index.js';
import '@beehexa/design-tokens/css';
type ExtraHandle = WorkflowCanvasHandle & { validate?: (connection: Readonly<WorkflowConnection>) => boolean; capacityAdvisory?: 'single' | number };
const make = (id: string, reentrant = false) => {
  const events: string[] = []; const advisories: unknown[] = []; const proposals: unknown[] = [];
  const source: ExtraHandle = { id: 'out', kind: 'source', side: 'right', validate: () => { events.push('source'); return true; } };
  let canvas: ReturnType<typeof createWorkflowCanvas>;
  const target: ExtraHandle = { id: 'in', kind: 'target', side: 'left', capacityAdvisory: 0, validate: () => {
    events.push('target');
    if (reentrant) { const graph = canvas.getSnapshot(); canvas.setGraph({ ...graph, nodes: graph.nodes.filter(node => node.id !== 'b') }); }
    return true;
  } };
  const connection = { validate: () => { events.push('global'); return false; }, onCapacityAdvisory: (event: unknown) => advisories.push(event), dragThreshold: id === 'canvas' ? 0 : 1 } as NonNullable<Parameters<typeof createWorkflowCanvas>[2]>['connection'];
  canvas = createWorkflowCanvas(document.querySelector<HTMLElement>(`#${id}`)!, { nodes: [
    { id: 'a', label: 'A', position: { x: 20, y: 50 }, width: 100, height: 50, handles: [source] },
    { id: 'b', label: 'B', position: { x: 250, y: 50 }, width: 100, height: 50, handles: [target] },
  ], edges: [] }, { jumps: false, controlled: { edges: true }, connection });
  canvas.setViewport({ x: 0, y: 0, zoom: 1 });
  canvas.graphState.subscribeProposals(event => { if (event.collection === 'edges') proposals.push(event); });
  return { canvas, events, advisories, proposals };
};
Object.assign(window, { handlePolicyFixture: { pointer: make('canvas'), click: make('controlled'), reentrant: make('reentrant', true) } });
