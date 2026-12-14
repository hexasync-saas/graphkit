import { createWorkflowCanvas } from '../src/canvas.js';
const host = document.querySelector<HTMLElement>('#host')!; const result = document.querySelector<HTMLElement>('#result')!;
let first = 0; let second = 0;
let captures = 0; let bubbles = 0;
const next = () => { second++; };
const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'A', position: { x: 50, y: 50 }, ariaRole: 'group', domAttributes: { 'data-host': 'one', 'aria-description': 'Host', onKeyup: () => { first++; canvas.graphState.updateNode('a', { domAttributes: { 'data-host': 'two', 'aria-description': 'Host updated', onKeyup: next } }); } } }], edges: [] });
const node = host.querySelector<HTMLElement>('[data-node-id="a"]')!;
Object.assign(window, { fixture: {
  read: () => ({ role: node.getAttribute('role'), data: node.dataset.host, description: node.getAttribute('aria-description'), first, second }),
  fire: () => node.dispatchEvent(new KeyboardEvent('keyup', { bubbles: true })),
  modifiers: () => { const graph = canvas.getSnapshot(); canvas.setGraph({ ...graph, nodes: graph.nodes.map(item => ({ ...item, domAttributes: { onKeyupCaptureOnce: () => { captures++; }, onKeyupPassive: () => { bubbles++; } } })) }); node.dispatchEvent(new KeyboardEvent('keyup', { bubbles: true })); node.dispatchEvent(new KeyboardEvent('keyup', { bubbles: true })); return { captures, bubbles }; },
  custom: () => { const calls: string[] = []; const graph = canvas.getSnapshot(); canvas.setGraph({ ...graph, nodes: graph.nodes.map(item => ({ ...item, domAttributes: { 'on:HostEventOnce': [() => calls.push('first'), (event: Event) => { calls.push('second'); event.stopImmediatePropagation(); }, () => calls.push('third')] } })) }); node.dispatchEvent(new Event('hostevent')); node.dispatchEvent(new Event('HostEvent')); node.dispatchEvent(new Event('HostEvent')); return calls; },
  trace: () => canvas.trace('a', { direction: 'out', depth: 1 }), clear: () => canvas.clearTrace(), destroy: () => canvas.destroy(),
} });
result.textContent = 'ready';
