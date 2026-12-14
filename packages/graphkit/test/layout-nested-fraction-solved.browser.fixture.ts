import { createWorkflowCanvas } from '../src/canvas.js';

const host = document.querySelector<HTMLElement>('#host')!;
const mode = new URLSearchParams(location.search).get('mode') ?? 'managed';
const parentExtent = new URLSearchParams(location.search).has('parent');
const mixedExtent = new URLSearchParams(location.search).has('mixed');
const tightExtent = new URLSearchParams(location.search).has('tight');
const tupleWidthChange = mode === 'tuple-css';
const controlled = ['controlled', 'controlled-repeat', 'defer', 'stale', 'reentry', 'post-host-mutation-controlled', 'cancel-post-input-controlled'].includes(mode);
const outcomes: string[] = []; const errors: string[] = []; let proposals = 0; let following = 0; let proposalZoom = 0; let applied = 0;
if (mode === 'margin' || mode === 'important') {
  const style = document.createElement('style');
  style.textContent = mode === 'margin' ? '[data-node-id="a"]{margin-left:5px!important}' : '[data-node-id="a"]{left:350.4px!important}';
  document.head.append(style);
}
if (mode === 'css') {
  const style = document.createElement('style');
  style.textContent = '[data-node-id="b"][style*="left: 290"]{width:100px!important}'; document.head.append(style);
}
if (tupleWidthChange) {
  const style = document.createElement('style');
  style.textContent = '[data-node-id="a"][style*="top: 58px"]{width:100000.046875px!important}';
  document.head.append(style);
}
const canvas = createWorkflowCanvas(host, { nodes: [
  { id:'g', label:'Group', position:{x:100,y:100}, width:tupleWidthChange ? 101000 : 600, height:400, group:{expanded:true} },
  { id:'a', label:'A', parentId:'g', position:{x:260,y:120}, width:tupleWidthChange ? 100000 : 40.4, height:40, extent:parentExtent || mixedExtent ? 'parent' : [[250,0],[tupleWidthChange ? 100250 : tightExtent ? 290.4 : 291,300]] },
  { id:'b', label:'B', parentId:'g', position:{x:tupleWidthChange ? 100500 : 400,y:120}, width:40.4, height:40, extent:parentExtent ? 'parent' : tupleWidthChange ? [[100350,0],[100700,300]] : [[270,0],[350,300]] },
], edges:[] }, {
  controlled:{nodes:controlled}, jumps:false,
  viewerActions:{ onLayoutOutcome: outcome => outcomes.push(outcome), onError: error => errors.push(String(error)) },
});
canvas.on('layoutApplied', () => applied++);
const header = host.querySelector<HTMLElement>('[data-workflow-group-header]')!;
header.style.height = '40.4px';
let measurementStarts = 0;
let measurementDisconnects = 0;
const NativeResizeObserver = window.ResizeObserver;
if (mode === 'cancel-measure' || mode === 'missing-post-measure' || mode.startsWith('post-host-mutation') || mode === 'post-graph-change' || mode.startsWith('cancel-post-input')) {
  window.ResizeObserver = class extends NativeResizeObserver {
    private suppressDelivery = false;
    constructor(callback: ResizeObserverCallback) {
      const seen = new Set<Element>();
      super((entries, observer) => {
        for (const entry of entries) seen.add(entry.target);
        callback(entries, observer);
        if (mode.startsWith('post-host-mutation') && measurementStarts === 2 && seen.size >= 4) {
          const style = document.createElement('style'); style.textContent = '[data-node-id=b]{width:100px!important}'; document.head.append(style);
        }
      });
    }

    observe(target: Element, options?: ResizeObserverOptions) {
      if (target === header) {
        measurementStarts++;
        this.suppressDelivery = mode === 'missing-post-measure' && measurementStarts === 2;
        if (mode.startsWith('cancel-post-input') && measurementStarts === 2) queueMicrotask(() => host.querySelector<HTMLElement>('.graphkit-canvas')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));
        if (mode === 'cancel-measure' || (mode === 'post-graph-change' && measurementStarts === 2)) queueMicrotask(() => {
          const next = canvas.graphState.getSnapshot();
          next.nodes[0]!.label = 'host change';
          canvas.graphState.sync(next);
        });
      }
      if (!this.suppressDelivery) super.observe(target, options);
    }

    disconnect() {
      measurementDisconnects++;
      super.disconnect();
    }
  };
}
canvas.graphState.subscribeProposals(event => {
  if (event.collection !== 'nodes') return;
  proposals++; proposalZoom = canvas.getViewport().zoom;
  if (!controlled || mode === 'defer') return;
  const next = canvas.graphState.getSnapshot();
  if (mode === 'reentry') next.nodes[0]!.label = 'host change';
  else for (const change of event.changes) if (change.type === 'update') {
    const node = next.nodes.find(item => item.id === change.id); if (node) Object.assign(node, change.patch);
  }
  canvas.graphState.sync(next);
  if (mode === 'stale') host.querySelector<HTMLElement>('[data-node-id=b]')!.style.width = '100px';
});
canvas.graphState.subscribeProposals(event => { if (event.collection === 'nodes') following++; });
Object.assign(window, { fixture: {
  point() { const rect = host.querySelector<HTMLElement>('button[title="Auto layout"]')!.getBoundingClientRect(); return { x:rect.x+rect.width/2, y:rect.y+rect.height/2 }; },
  zoom(value: number) { canvas.setViewport({ x:0, y:0, zoom:value }); },
  sample() {
    const a = host.querySelector<HTMLElement>('[data-node-id=a]')!.getBoundingClientRect();
    const b = host.querySelector<HTMLElement>('[data-node-id=b]')!.getBoundingClientRect();
    const frame = host.querySelector<HTMLElement>('[data-node-id=g]')!.getBoundingClientRect();
    return { outcomes:[...outcomes], errors:[...errors], proposals, following, proposalZoom, zoom:canvas.getViewport().zoom, applied, measurementStarts, measurementDisconnects,
      a:canvas.graphState.getNode('a')?.position, b:canvas.graphState.getNode('b')?.position,
      hostLabel:canvas.graphState.getNode('g')?.label, ar:a.right, al:a.left, at:a.top, bl:b.left, br:b.right,
      headerBottom:header.getBoundingClientRect().bottom, frameLeft:frame.left, frameRight:frame.right, frameBottom:frame.bottom, ab:a.bottom, bb:b.bottom, bt:b.top };
  },
  destroy() { canvas.destroy(); window.ResizeObserver = NativeResizeObserver; },
} });
