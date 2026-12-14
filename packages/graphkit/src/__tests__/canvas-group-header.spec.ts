// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { createWorkflowCanvas, type WorkflowCanvasRendererContext } from '../canvas.js';
import { createWorkflowRendererRegistry } from '../renderer-registry.js';
import { createWorkflowGroupHeader } from '../group-header.js';

afterEach(() => { vi.restoreAllMocks(); document.body.replaceChildren(); });
let renderedZoom = 1;
function geometry() {
  renderedZoom = 1;
  // Group header anchoring measures untransformed header/frame rects at render scale; keep the rects consistent with the mocked offsets and frame border.
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function(this: Element) { const element = this as HTMLElement; if (!element.hasAttribute('data-workflow-group-header')) return new DOMRect(0, 0, 0, 0); const parent = element.offsetParent as HTMLElement | null; return new DOMRect((element.offsetLeft + (parent?.clientLeft ?? 0)) * renderedZoom, (element.offsetTop + (parent?.clientTop ?? 0)) * renderedZoom, element.offsetWidth * renderedZoom, element.offsetHeight * renderedZoom); });
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(function(this: HTMLElement) { if (this.hasAttribute('data-workflow-group-header')) return 124; if (this.hasAttribute('data-workflow-group-card')) return 100; return Number.parseFloat(this.style.width) || 100; });
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function(this: HTMLElement) { if (this.hasAttribute('data-workflow-group-header') || this.hasAttribute('data-workflow-group-card')) return 40; return Number.parseFloat(this.style.height) || 40; });
  vi.spyOn(HTMLElement.prototype, 'offsetLeft', 'get').mockImplementation(function(this: HTMLElement) { return this.dataset.workflowGroupFramed === 'true' ? 60 : 0; });
  vi.spyOn(HTMLElement.prototype, 'offsetTop', 'get').mockImplementation(function(this: HTMLElement) { return this.dataset.workflowGroupFramed === 'true' ? 16 : 0; });
}

it('renders a centered frame header and preserves its screen anchor when collapsing', () => {
  geometry(); const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'g', label: 'Group', position: { x: 100, y: 50 }, width: 300, height: 200, group: { expanded: true }, cardLook: { title: 'Group' }, shape: 'stadium' }, { id: 'c', label: 'Child', position: { x: 50, y: 90 }, parentId: 'g', width: 80, height: 40 }], edges: [] });
  const node = host.querySelector<HTMLElement>('[data-node-id="g"]')!; const header = node.querySelector<HTMLElement>('[data-workflow-group-header]')!;
  expect(header.dataset.workflowGroupFramed).toBe('true'); expect(header.querySelector('[data-workflow-group-outline]')).not.toBeNull(); expect(header.textContent).toContain('Group');
  canvas.setViewport({ x: 0, y: 0, zoom: 2 }); renderedZoom = 2; const request = canvas.requestGroupToggle('g')!; const graph = canvas.getSnapshot();
  expect(canvas.applyGroupLayout(request, { ...graph, nodes: graph.nodes.map(item => item.id === 'g' ? { ...item, group: { expanded: false }, position: { x: 160, y: 66 } } : item) })).toBe(true);
  expect(header.dataset.workflowGroupFramed).toBe('false'); expect(canvas.getViewport()).toEqual({ x: 0, y: 0, zoom: 2 }); expect(host.querySelector('[data-node-id="c"]')).toBeNull(); canvas.destroy();
});

it('leaves a custom group renderer in control of its own content', () => {
  geometry(); const host = document.createElement('div'); document.body.append(host); const registry = createWorkflowRendererRegistry<WorkflowCanvasRendererContext>(() => {});
  registry.register('node', 'custom-group', container => { container.textContent = 'Custom group'; return { update() {}, dispose() {} }; });
  const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'g', label: 'Group', type: 'custom-group', position: { x: 0, y: 0 }, group: { expanded: false }, cardLook: { title: 'Title' } }], edges: [] }, { renderers: registry });
  expect(host.querySelector('[data-workflow-group-header]')).toBeNull(); expect(host.textContent).toContain('Custom group'); canvas.destroy();
});

it('keeps an expanded empty group as a header and removes the toggle reservation when noncollapsible', () => {
  geometry(); const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'g', label: 'Empty group', position: { x: 0, y: 0 }, group: { expanded: true, collapsible: false } }], edges: [] });
  const header = host.querySelector<HTMLElement>('[data-workflow-group-header]')!; expect(header.dataset.workflowGroupFramed).toBe('false'); expect(header.textContent).toContain('Empty group'); expect(host.querySelector('[data-group-toggle]')).toBeNull(); expect(header.lastElementChild?.hasAttribute('hidden')).toBe(true); canvas.destroy();
});

it('includes an expanded frame border when preserving its header anchor', () => {
  geometry();
  const border=function(this:HTMLElement) { return this.dataset.nodeId==='g' && this.querySelector<HTMLElement>('[data-workflow-group-header]')?.dataset.workflowGroupFramed==='true' ? 1 : 0; };
  vi.spyOn(HTMLElement.prototype,'clientLeft','get').mockImplementation(border);vi.spyOn(HTMLElement.prototype,'clientTop','get').mockImplementation(border);
  vi.spyOn(HTMLElement.prototype,'offsetParent','get').mockImplementation(function(this:HTMLElement){return this.hasAttribute('data-workflow-group-header') ? this.parentElement : null;});
  const host=document.createElement('div');document.body.append(host);const canvas=createWorkflowCanvas(host,{nodes:[{id:'g',label:'Group',position:{x:100,y:50},width:300,height:200,group:{expanded:true}},{id:'c',label:'Child',position:{x:50,y:90},parentId:'g',width:80,height:40}],edges:[]});
  try {canvas.setViewport({x:0,y:0,zoom:2});renderedZoom=2;const request=canvas.requestGroupToggle('g')!;const graph=canvas.getSnapshot();
    expect(canvas.applyGroupLayout(request,{...graph,nodes:graph.nodes.map(item=>item.id==='g'?{...item,group:{expanded:false},position:{x:160,y:66}}:item)})).toBe(true);
    expect(canvas.getViewport()).toEqual({x:2,y:2,zoom:2});
  } finally {canvas.destroy();host.remove();}
});

it('keeps the group toggle target at screen scale as the viewport zoom changes', () => {
  geometry(); const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'g', label: 'Group', position: { x: 0, y: 0 }, width: 200, height: 80, group: { expanded: false } }], edges: [] });
  const toggle = host.querySelector<HTMLButtonElement>('[data-group-toggle]')!; canvas.setViewport({ x: 0, y: 0, zoom: 0.5 }); expect(toggle.style.transform).toBe('scale(2)'); canvas.setViewport({ x: 0, y: 0, zoom: 2 }); expect(toggle.style.transform).toBe('scale(0.5)'); canvas.destroy();
});

it.each([24 / 0.7, 24 / 0.9])('reports a fractional toggle size %s as unchanged on an identical request and rewrites a cleared style', size => {
  const header = createWorkflowGroupHeader(document, () => {}); const space = header.header.lastElementChild as HTMLElement;
  // Browsers serialize fractional px to six significant digits (Chromium: 24 / 0.7 -> "34.2857px"); jsdom keeps full precision.
  for (const key of ['width', 'height'] as const) { let value = ''; Object.defineProperty(space.style, key, { configurable: true, get: () => value, set: (next: string) => { value = /^[\d.]+px$/.test(next) ? `${Number(Number.parseFloat(next).toPrecision(6))}px` : next; } }); }
  expect(header.setToggleSize(size, size)).toBe(true); expect(space.style.width).not.toBe(`${size}px`);
  expect(header.setToggleSize(size, size)).toBe(false);
  space.style.width = ''; expect(header.setToggleSize(size, size)).toBe(true); expect(space.style.width).not.toBe('');
  expect(header.setToggleSize(size + 1, size)).toBe(true);
});
