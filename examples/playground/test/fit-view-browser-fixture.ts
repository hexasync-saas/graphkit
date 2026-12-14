import { createWorkflowCanvas } from '../../../packages/graphkit/src/index.js';
import '@beehexa/design-tokens/css';
const graph = { nodes: [
  { id: 'a', label: 'A', position: { x: 0, y: 0 }, width: 400, height: 100 },
  { id: 'b', label: 'B', position: { x: 1000, y: 0 }, width: 400, height: 100 },
  { id: 'hidden', label: 'Hidden', hidden: true, position: { x: 2000, y: 0 }, width: 100, height: 100 },
  { id: 'group', label: 'Group', position: { x: 2500, y: 0 }, width: 300, height: 200, group: { expanded: false } },
  { id: 'child', label: 'Child', parentId: 'group', position: { x: 40, y: 30 }, width: 100, height: 100 },
], edges: [] };
const canvas = createWorkflowCanvas(document.querySelector<HTMLElement>('#canvas')!, graph, { jumps: false });
let decision: 'defer' | 'reject' = 'defer'; const proposals: unknown[] = [];
const controlled = createWorkflowCanvas(document.querySelector<HTMLElement>('#controlled')!, graph, { jumps: false, navigation: { controlled: true, request: next => { proposals.push({ ...next }); return decision; } } });
Object.assign(window, { fitViewFixture: { canvas, controlled, proposals, setDecision: (value: 'defer' | 'reject') => { decision = value; } } });
