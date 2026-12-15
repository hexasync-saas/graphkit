import { createWorkflowCanvas } from '../src/canvas.js';
import { createWorkflowRendererRegistry } from '../src/renderer-registry.js';
const host = document.querySelector<HTMLElement>('#host')!; const result = document.querySelector<HTMLElement>('#result')!;
let first = 0; let second = 0; const next = () => { second++; };
const registry = createWorkflowRendererRegistry<any>(() => {});
registry.register('edge', 'custom', el => { const path = document.createElementNS('http://www.w3.org/2000/svg', 'path'); path.dataset.customContent = ''; el.append(path); return { update() {}, dispose() {} }; });
const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'A', position: { x: 50, y: 50 } }, { id: 'b', label: 'B', position: { x: 300, y: 50 } }], edges: [{ id: 'e', source: 'a', target: 'b', type: 'custom', label: 'Label', domAttributes: { 'data-host': 'one', 'aria-description': 'Host', onKeyup: () => { first++; const graph = canvas.getSnapshot(); canvas.setGraph({ ...graph, edges: graph.edges.map(edge => edge.id === 'e' ? { ...edge, domAttributes: { 'data-host': 'two', 'aria-description': 'Host', onKeyup: next } } : edge) }); } } }] }, { renderers: registry, controlled: { edges: true } });
const path = host.querySelector<SVGElement>('[data-edge-hit="e"]')!; const group = path.parentElement!;
Object.assign(window, { fixture: {
  read: () => ({ data: group.getAttribute('data-host'), description: group.getAttribute('aria-description'), first, second }),
  fire: (which: string) => (which === 'path' ? path : host.querySelector(which === 'label' ? '[data-edge-label="e"]' : '[data-custom-content]')!).dispatchEvent(new KeyboardEvent('keyup', { bubbles: true })),
  trace: () => canvas.trace('a', { direction: 'out', depth: 1 }), clear: () => canvas.clearTrace(), destroy: () => canvas.destroy(),
} });
result.textContent = 'ready';
