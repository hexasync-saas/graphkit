import { createWorkflowCanvas } from '../../../packages/graphkit/src/index.js';
import '@beehexa/design-tokens/css';
const host = document.querySelector<HTMLElement>('#canvas')!;
const canvas = createWorkflowCanvas(host, { nodes: [
  { id: 'a', label: 'A', position: { x: 10, y: 10 }, width: 80, height: 40 },
  { id: 'b', label: 'B', position: { x: 600, y: 10 }, width: 80, height: 40 },
  { id: 'hidden', label: 'Hidden', position: { x: 10, y: 10 }, width: 80, height: 40, hidden: true },
], edges: [] }, { jumps: false, controlled: { nodes: true } });
const proposals: unknown[] = [];
canvas.graphState.subscribeProposals(event => proposals.push(event));
Object.assign(window, { geometrySourceFixture: { canvas, proposals } });
