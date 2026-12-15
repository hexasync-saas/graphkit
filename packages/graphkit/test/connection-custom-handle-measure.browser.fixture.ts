// F12 browser evidence: a host custom handle that resizes after mount, then strict/loose
// connection validation through trusted pointer gestures. Mode from <html data-mode>.
import { createWorkflowCanvas, type WorkflowCanvasRendererContext } from '../src/canvas.js';
import { createWorkflowRendererRegistry } from '../src/renderer-registry.js';
const host = document.querySelector<HTMLElement>('#host')!;
const mode = (document.documentElement.dataset.mode || 'strict') as 'strict' | 'loose';
let box!: HTMLElement;
const registry = createWorkflowRendererRegistry<WorkflowCanvasRendererContext>(() => {});
registry.register('handle', 'grow', (container) => { box = document.createElement('div'); box.style.cssText = 'width:6px;height:6px;background:#f80'; container.append(box); return { update() {}, dispose() { box.remove(); } }; });
const canvas = createWorkflowCanvas(host, { nodes: [
  { id: 'a', label: 'A', position: { x: 60, y: 120 }, width: 140, height: 80, handles: [{ id: 'out', kind: 'source', side: 'right', type: 'grow', validate: c => c.target !== 'c' }] },
  { id: 'b', label: 'B', position: { x: 420, y: 60 }, width: 140, height: 80, handles: [{ id: 'in', kind: 'target', side: 'left' }, { id: 'bsrc', kind: 'source', side: 'top' }] },
  { id: 'c', label: 'C', position: { x: 420, y: 300 }, width: 140, height: 80, handles: [{ id: 'cin', kind: 'target', side: 'left', validate: () => false }] },
  // Target-side validate is not consulted for a pointer drag: Vue Flow 2.0.3 useHandle passes the DRAGGED handle's
  // isValidConnection (dist/index.mjs:957-983), and vanilla connection-session.ts:84 uses start.validate likewise.
  { id: 'd', label: 'D', position: { x: 700, y: 180 }, width: 120, height: 70, handles: [{ id: 'din', kind: 'target', side: 'left', validate: () => false }] },
], edges: [] }, { jumps: false, renderers: registry, connection: { mode } });
const root = host.querySelector<HTMLElement>('.graphkit-canvas')!;
const frames = (n = 3) => new Promise<void>(r => { const s = (k: number) => k ? requestAnimationFrame(() => s(k - 1)) : r(); s(n); });
const handleEl = (node: string, id: string) => host.querySelector<HTMLElement>(`[data-node-id="${node}"] [data-handle-id="${id}"]`)!;
const flowRect = (el: Element) => { const r = el.getBoundingClientRect(); const o = root.getBoundingClientRect(); const v = canvas.getViewport(); return { x: (r.left - o.left - v.x) / v.zoom, y: (r.top - o.top - v.y) / v.zoom, width: r.width / v.zoom, height: r.height / v.zoom }; };
const bounds = (node: string, id: string) => { const b = canvas.getInternalNode(node)!.internals.handleBounds; return [...(b?.source ?? []), ...(b?.target ?? [])].find(h => h.id === id); };
Object.assign(window, { probe: { ready: true, mode,
  async settle() { await document.fonts.ready; await frames(); },
  measure: (node: string, id: string) => ({ internal: bounds(node, id), dom: flowRect(handleEl(node, id)) }),
  async grow(size: number, zoom?: number) { if (zoom) canvas.setViewport({ x: 20, y: 10, zoom }); box.style.width = `${size}px`; box.style.height = `${size}px`; await frames(4); },
  // A point inside the grown handle but outside the original 6x6 box (lower-right corner area).
  growPoint: () => { const r = handleEl('a', 'out').getBoundingClientRect(); return { x: r.right - 3, y: r.bottom - 3 }; },
  center: (node: string, id: string) => { const r = handleEl(node, id).getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; },
  edges: () => canvas.graphState.getSnapshot().edges.map(e => `${e.source}:${e.sourceHandle ?? ''}->${e.target}:${e.targetHandle ?? ''}`),
  active: () => !!canvas.getConnectionState(),
  destroy: () => canvas.destroy(),
} });
