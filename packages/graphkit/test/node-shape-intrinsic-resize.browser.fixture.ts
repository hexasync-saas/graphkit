import { createWorkflowCanvas } from '../src/canvas.js';

if (new URLSearchParams(location.search).has('no-observer')) {
  Object.defineProperty(window, 'ResizeObserver', { configurable: true, value: undefined });
}

const host = document.querySelector<HTMLElement>('#host')!;
const canvas = createWorkflowCanvas(host, {
  nodes: [{
    id: 'intrinsic',
    shape: 'diamond',
    position: { x: 20, y: 20 },
    style: { width: 'max-content' },
    resizable: true,
    resizeVisible: true,
    cardLook: { title: 'Synchronize workflow' },
  }],
  edges: [],
}, { jumps: false, controlled: { nodes: true } });
canvas.setViewport({ x: 0, y: 0, zoom: 1 });

const element = host.querySelector<HTMLElement>('[data-node-id=intrinsic]')!;
const outline = element.querySelector<SVGPathElement>('[data-node-shape]')!;
const proposals: number[] = [];
canvas.graphState.subscribeProposals(event => {
  if (event.collection !== 'nodes') return;
  for (const change of event.changes) {
    if (change.type === 'update' && change.id === 'intrinsic' && change.patch.width !== undefined) {
      proposals.push(change.patch.width);
    }
  }
});

Object.assign(window, { fixture: {
  setHostWidth(value: string) { element.style.setProperty('width', value, 'important'); },
  resizePoint() {
    const handle = host.querySelector<HTMLElement>('[data-resize-handle=e]')!;
    const rect = handle.getBoundingClientRect();
    return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
  },
  read() {
    const node = canvas.graphState.getNode('intrinsic')!;
    const shape = outline.getBBox();
    return {
      width: element.offsetWidth,
      height: element.offsetHeight,
      widthStyle: element.style.width,
      heightStyle: element.style.height,
      outlineWidth: shape.width,
      outlineHeight: shape.height,
      graphWidth: node.width,
      graphHeight: node.height,
      proposals: [...proposals],
    };
  },
  destroy() { canvas.destroy(); },
} });
