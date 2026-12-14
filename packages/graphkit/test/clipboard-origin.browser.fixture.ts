import { createWorkflowCanvas } from '../src/canvas.js';
import { copyWorkflowSelection, pasteWorkflowSelection } from '../src/clipboard.js';

const host = document.querySelector<HTMLElement>('#host')!;
const targetHost = document.createElement('div'); targetHost.style.cssText = 'width:800px;height:600px'; document.body.append(targetHost);
const source = createWorkflowCanvas(host, { nodes: [
  { id: 'p', position: { x: 100, y: 100 }, width: 100, height: 200, style: { width: '200px' }, group: { expanded: true } },
  { id: 'c', parentId: 'p', position: { x: 50, y: 50 }, width: 20, height: 20 },
], edges: [] }, { nodeOrigin: [.5, .5], jumps: false });
const target = createWorkflowCanvas(targetHost, { nodes: [], edges: [] }, { nodeOrigin: [0, 0], jumps: false });
let text = '';
const clipboard = { async writeText(value: string) { text = value; }, async readText() { return text; } };
Object.assign(window, { fixture: {
  async run() {
    const before = source.getNodeBounds('c');
    await copyWorkflowSelection(source.graphState, clipboard, {
      nodeIds: ['c'], defaultOrigin: source.getNodeGeometryPolicy().nodeOrigin,
      measureNode: node => source.getNodeBounds(node.id),
    });
    const outcome = await pasteWorkflowSelection(target.graphState, clipboard, { request: () => 'accept' });
    return { before, after: target.getNodeBounds('c-copy'), outcome };
  },
  destroy() { source.destroy(); target.destroy(); targetHost.remove(); },
} });
