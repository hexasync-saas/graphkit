import { createWorkflowCanvas } from '../../../packages/graphkit/src/index.js';
import '@beehexa/design-tokens/css';
const graph = { nodes: [
  { id: 'group', label: 'Group', position: { x: 100, y: 50 }, width: 200, height: 150, group: { expanded: false } },
  { id: 'child', label: 'Child', parentId: 'group', position: { x: 30, y: 30 }, width: 100, height: 80 },
], edges: [] };
const actions: string[] = [];
const canvas = createWorkflowCanvas(document.querySelector<HTMLElement>('#canvas')!, graph, { jumps: false, onControlAction: event => actions.push(event.type) });
const proposals: unknown[] = [];
const controlled = createWorkflowCanvas(document.querySelector<HTMLElement>('#controlled')!, graph, { jumps: false, navigation: { controlled: true, request: value => { proposals.push({ ...value }); return 'defer'; } } });
let pending: Promise<string> | undefined; let outcome: string | undefined;
function start(options: Parameters<typeof canvas.fitViewAsync>[0] = {}) { outcome = undefined; pending = canvas.fitViewAsync(options).then(value => { outcome = value; return value; }); }
Object.assign(window, { fitAsyncFixture: { canvas, controlled, proposals, actions, start, get pending() { return pending; }, get outcome() { return outcome; } } });
