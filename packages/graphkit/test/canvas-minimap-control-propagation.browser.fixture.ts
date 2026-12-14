import { createWorkflowCanvas } from '../src/canvas.js';
const outer = document.querySelector<HTMLElement>('#host')!;
const mode = document.documentElement.dataset.mode ?? 'light';
const container = mode === 'canvas-closed' ? (() => { const element = document.createElement('div'); outer.attachShadow({ mode: 'closed' }).append(element); element.style.cssText = 'width:800px;height:600px'; return element; })() : outer;
let control!: HTMLTextAreaElement; let downs = 0; let wheels = 0; let trusted = true;
outer.addEventListener('pointerdown', event => { downs++; trusted &&= event.isTrusted; });
outer.addEventListener('wheel', event => { wheels++; trusted &&= event.isTrusted; });
const canvas = createWorkflowCanvas(container, { nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 }, width: 400, height: 300 }], edges: [] }, {
  navigation: { controlled: mode === 'controlled' },
  minimap: { autoHide: false, nodeRenderer: group => {
    const foreign = document.createElementNS('http://www.w3.org/2000/svg', 'foreignObject'); foreign.setAttribute('width', '400'); foreign.setAttribute('height', '300');
    control = document.createElement('textarea'); control.style.cssText = 'width:300px;height:200px';
    if (mode === 'open' || mode === 'closed') { const boundary = document.createElement('div'); if (mode === 'closed') boundary.className = 'nopan nowheel'; boundary.attachShadow({ mode }).append(control); foreign.append(boundary); } else foreign.append(control);
    group.append(foreign); return { update() {}, dispose() {} };
  } },
});
const root = container.querySelector<HTMLElement>('.graphkit-canvas')!;
Object.defineProperties(root, { clientWidth: { value: 800 }, clientHeight: { value: 600 } });
canvas.setViewport({ x: 0, y: 0, zoom: 1 });
Object.assign(window, { probe: { point() { const rect = control.getBoundingClientRect(); return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 }; }, read() { return { downs, wheels, trusted, viewport: canvas.getViewport() }; }, destroy() { canvas.destroy(); } } });
