import { createWorkflowCanvas } from '../src/canvas.js';

const container = document.querySelector<HTMLElement>('#host')!;
const mode = location.search;
// F34 route variants: orthogonal (core router, no builtin type), bezier (builtin type), self (self-loop a->a).
const route = new URLSearchParams(location.search).get('route') ?? 'orthogonal';
if (!['orthogonal', 'bezier', 'self'].includes(route)) throw Error(`unknown route ${route}`);
const observedErrors: string[] = [];
window.addEventListener('error', event => { observedErrors.push(event.message); });
Object.assign(window, { observedErrors });
const shadow = mode.includes('shadow') || mode.includes('closed')
  ? container.attachShadow({ mode: mode.includes('closed') ? 'closed' : 'open' }) : undefined;
const host = shadow ? document.createElement('div') : container;
if (shadow) { host.style.cssText = 'width:800px;height:600px'; shadow.append(host); }
const canvas = createWorkflowCanvas(host, {
  nodes: [{ id: 'a', position: { x: 0, y: 0 }, width: 40, height: 40 }, { id: 'b', position: { x: 240, y: 0 }, width: 40, height: 40 }],
  edges: [{ id: 'ab', source: 'a', target: route === 'self' ? 'a' : 'b', ...(route === 'bezier' ? { type: 'bezier' } : {}), editable: true, controlPoints: [{ x: 140, y: 100 }] }],
}, { jumps: false, controlled: { edges: mode.includes('controlled') }, gesture: { panOnDrag: !mode.includes('missing-id') } });
canvas.setViewport({ x: 0, y: 0, zoom: .5 });
let primary = 0; let block = false; let captureSecondary = false; let secondPointer = 0; let paneDowns = 0; let paneClicks = 0;
const starts: string[] = []; const outcomes: string[] = []; const viewportTypes: string[] = [];
canvas.on('edgeGeometry', event => { if (event.type === 'start') starts.push(event.edgeId); if (event.type === 'end') outcomes.push(event.outcome ?? 'none'); });
canvas.on('viewport', event => viewportTypes.push(event.type));
host.addEventListener('pointerdown', event => {
  if (event.pointerType === 'touch') { if (event.isPrimary) primary = event.pointerId; else secondPointer = event.pointerId; }
  if ((event.target as Element).hasAttribute('data-workflow-scene')) { paneDowns++; if (block) event.preventDefault(); }
  if (captureSecondary && !event.isPrimary) { secondPointer = event.pointerId; host.setPointerCapture(event.pointerId); }
});
host.addEventListener('click', event => { if ((event.target as Element).hasAttribute('data-workflow-scene')) paneClicks++; });
for (const type of ['pointermove', 'pointerup', 'pointercancel'] as const) host.addEventListener(type, event => { if (mode.includes('stop') && !event.isPrimary) event.stopPropagation(); });
Object.assign(window, { fixture: {
  isScene(x: number, y: number) { return (shadow ?? document).elementFromPoint(x, y)?.hasAttribute('data-workflow-scene'); },
  armReentrantStart() {
    let fired = false;
    canvas.on('viewport', event => {
      if (event.type !== 'start' || fired) return;
      fired = true;
      const scene = host.querySelector<HTMLElement>('[data-workflow-scene]')!;
      scene.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, pointerId: primary, pointerType: 'touch', clientX: 80, clientY: 60 }));
      if (mode.includes('replace-pan') || mode.includes('replace-same-id')) {
        scene.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, pointerId: mode.includes('same-id') ? primary : secondPointer, pointerType: 'mouse', isPrimary: true, clientX: 400, clientY: 300 }));
      } else canvas.setViewport({ x: 10, y: 0, zoom: .5 });
    });
  },
  probeAfterReentry() {
    const scene = host.querySelector<HTMLElement>('[data-workflow-scene]')!;
    const before = canvas.getViewport();
    if (mode.includes('missing-id')) {
      const rect = host.querySelector<SVGElement>('[data-edge-control=ab]')!.getBoundingClientRect();
      const x = rect.x + rect.width / 2, y = rect.y + rect.height / 2 + 8;
      scene.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, cancelable: true, button: 0, clientX: x, clientY: y }));
      scene.dispatchEvent(new MouseEvent('pointermove', { bubbles: true, cancelable: true, button: 0, clientX: x + 5, clientY: y }));
    } else {
      const id = mode.includes('same-id') ? primary : secondPointer;
      if (!mode.includes('replace')) scene.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, pointerId: id, pointerType: 'mouse', isPrimary: true, clientX: 400, clientY: 300 }));
      scene.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, button: 0, pointerId: id, pointerType: 'mouse', isPrimary: true, clientX: 420, clientY: 300 }));
    }
    return { before, after: canvas.getViewport(), starts: [...starts] };
  },

  block(value: boolean) { block = value; },
  captureSecondary() { captureSecondary = true; },
  hasSecondary() { return host.hasPointerCapture(secondPointer); },
  cancelChangesViewport() { canvas.on('edgeGeometry', event => { if (event.type === 'cancel') canvas.setViewport({ x: 500, y: 30, zoom: 1 }); }); },
  throwStart() {
    let count = 0; canvas.on('viewport', event => { if (event.type === 'start' && ++count === 1) { if (mode.includes('replace-throw')) canvas.setViewport({ x: 500, y: 30, zoom: 1 }); throw Error('test begin failure'); } });
    window.addEventListener('error', event => event.preventDefault());
  },
  point() { const rect = host.querySelector<SVGElement>('[data-edge-control=ab]')!.getBoundingClientRect(); return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 }; },
  read() { return { starts, outcomes, paneDowns, paneClicks, viewportTypes, viewport: canvas.getViewport(), points: canvas.getSnapshot().edges[0]!.controlPoints }; },
  route() { const path = host.querySelector<SVGPathElement>('[data-edge-id=ab] path, path[data-edge-id=ab]'); return { route, d: path?.getAttribute('d') ?? null, edge: canvas.getSnapshot().edges[0] }; },
  destroy() { canvas.destroy(); },
} });
document.querySelector('#result')!.textContent = 'ready';
