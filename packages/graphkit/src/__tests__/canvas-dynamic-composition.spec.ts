// @vitest-environment jsdom
import { expect, it } from 'vitest';
import { createWorkflowCanvas } from '../canvas.js';
import type { WorkflowCanvasCompositionOptions } from '../canvas-composition.js';

type RuntimeComposition = { setComposition(update: WorkflowCanvasCompositionOptions): void };
function fixture() {
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 }, selected: true }], edges: [] }, { minimap: { autoHide: false }, composition: { labels: { canvas: 'Sơ đồ', nodes: 'Các bước', connections: 'Liên kết' }, background: { pattern: 'dots', spacing: 24, offset: { x: 3, y: 4 } } } });
  const root = host.querySelector<HTMLElement>('.graphkit-canvas')!; Object.defineProperties(root, { clientWidth: { value: 400 }, clientHeight: { value: 300 } });
  canvas.setViewport({ x: 1000, y: 20, zoom: 1 }); const node = host.querySelector<HTMLElement>('[data-node-id=a]')!; node.focus();
  return { host, root, canvas, node, update: (value: WorkflowCanvasCompositionOptions) => (canvas as typeof canvas & RuntimeComposition).setComposition(value) };
}
const available = (element: Element | null): boolean => !!element && element.isConnected && !element.closest('[hidden], [style*="display: none"]');

it('updates independent controls, minimap and legend visibility and placement while retaining state and focus', () => {
  const { host, root, canvas, node, update } = fixture();
  try {
    const before = canvas.getSnapshot(); const viewport = canvas.getViewport();
    expect(available(root.querySelector('[aria-label="Zoom in"]'))).toBe(true);
    expect(available(root.querySelector('.graphkit-minimap'))).toBe(true);
    update({ controls: { visible: false }, minimap: { visible: false }, legend: { visible: false } });
    expect(available(root.querySelector('[aria-label="Zoom in"]'))).toBe(false);
    expect(available(root.querySelector('.graphkit-minimap'))).toBe(false);
    expect(available(root.querySelector('[aria-label="Legend"]'))).toBe(false);
    expect(canvas.getSnapshot()).toEqual(before); expect(canvas.getViewport()).toEqual(viewport); expect(document.activeElement).toBe(node);
    update({ controls: { visible: true, placement: { horizontal: 'left', vertical: 'top', x: 12, y: 14 } }, minimap: { visible: true, placement: { horizontal: 'left', vertical: 'bottom', x: 22, y: 32 } }, legend: { visible: true, placement: { horizontal: 'right', vertical: 'top', x: 18, y: 28 } } });
    const controls = root.querySelector<HTMLElement>('[aria-label="Zoom in"]')!.parentElement!;
    const minimap = root.querySelector<HTMLElement>('.graphkit-minimap')!.parentElement!;
    const legend = root.querySelector<HTMLElement>('.graphkit-legend')!.parentElement!;
    expect(available(controls)).toBe(true); expect(available(minimap)).toBe(true); expect(available(root.querySelector('[aria-label="Legend"]'))).toBe(true);
    expect([controls.style.left, controls.style.top, controls.style.right, controls.style.bottom]).toEqual(['12px', '14px', '', '']);
    expect([minimap.style.left, minimap.style.bottom, minimap.style.right, minimap.style.top]).toEqual(['22px', '32px', '', '']);
    expect([legend.style.right, legend.style.top, legend.style.left, legend.style.bottom]).toEqual(['18px', '28px', '', '']);
    expect(canvas.getSnapshot()).toEqual(before); expect(canvas.getViewport()).toEqual(viewport); expect(document.activeElement).toBe(node);
  } finally { canvas.destroy(); host.remove(); }
});

it('merges labels and background fields and rejects invalid updates without partial effects', () => {
  const { host, root, canvas, node, update } = fixture();
  try {
    const graph = canvas.getSnapshot(); const viewport = canvas.getViewport();
    update({ labels: { canvas: 'Quy trình' }, background: { pattern: 'cross', offset: { x: 8 } } });
    expect(root.getAttribute('aria-label')).toBe('Quy trình');
    expect(root.querySelector('[data-workflow-scene]')?.getAttribute('aria-label')).toBe('Các bước');
    expect(root.querySelector('svg[aria-label="Liên kết"]')).not.toBeNull();
    const background = root.querySelector<SVGElement>('[data-workflow-background]')!;
    expect(background.dataset.workflowBackground).toBe('cross'); expect(background.querySelector('pattern')?.getAttribute('width')).toBe('24');
    expect(background.querySelector('pattern')?.getAttribute('patternTransform')).toContain('translate(8 4)');
    const before = root.innerHTML;
    expect(() => update({ labels: { canvas: 'Should not apply' }, controls: { visible: false }, background: { spacing: -1 } })).toThrow(TypeError);
    expect(root.innerHTML).toBe(before); expect(root.getAttribute('aria-label')).toBe('Quy trình');
    expect(canvas.getSnapshot()).toEqual(graph); expect(canvas.getViewport()).toEqual(viewport); expect(document.activeElement).toBe(node);
  } finally { canvas.destroy(); host.remove(); }
});

it('updates composition before the host is attached to the document', () => {
  const host=document.createElement('div');const canvas=createWorkflowCanvas(host,{nodes:[],edges:[]});canvas.setComposition({controls:{visible:false},minimap:{visible:false}});
  expect(host.querySelector('[aria-label="Zoom in"]')).toBeNull();expect(host.querySelector('.graphkit-minimap')).toBeNull();
  canvas.setComposition({controls:{visible:true},minimap:{visible:true}});expect(host.querySelector('[aria-label="Zoom in"]')).not.toBeNull();expect(host.querySelector('.graphkit-minimap')).not.toBeNull();canvas.destroy();
});

it('moves controls from an edge-centered position back to a corner without retaining centering', () => {
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: [], edges: [] }, { composition: { controls: { placement: { horizontal: 'center', vertical: 'top' } } } });
  try {
    const controls = host.querySelector<HTMLButtonElement>('[aria-label="Zoom in"]')!.parentElement!;
    expect(controls.style.left).toBe('50%'); expect(controls.style.translate).toBe('-50%');
    canvas.setComposition({ controls: { placement: { horizontal: 'right', vertical: 'bottom' } } });
    expect(controls.style.left).toBe(''); expect(controls.style.right).toBe('8px'); expect(controls.style.translate).toBe('');
    canvas.setComposition({ controls: { placement: { horizontal: 'left', vertical: 'center' } } });
    expect(controls.style.top).toBe('50%'); expect(controls.style.translate).toBe('0px -50%');
    expect(() => canvas.setComposition({ controls: { placement: { horizontal: 'center', vertical: 'center' } } })).toThrow(/placement/);
    expect(controls.style.top).toBe('50%');
  } finally { canvas.destroy(); host.remove(); }
});

it('independently disables tools while retaining the active trace and graph', () => {
  const host=document.createElement('div');document.body.append(host);
  const canvas=createWorkflowCanvas(host,{nodes:[{id:'a',label:'A',position:{x:0,y:0}},{id:'b',label:'B',position:{x:200,y:0}}],edges:[{id:'ab',source:'a',target:'b'}]});canvas.trace('a',{direction:'out',depth:1});
  canvas.setComposition({find:{visible:false},help:{visible:false},trace:{visible:false}});expect(available(host.querySelector('[data-workflow-trace]'))).toBe(false);
  expect(host.querySelector('[data-node-id=b]')?.getAttribute('data-traced')).toBe('true');expect(available(host.querySelector('[aria-label="Find a node"]'))).toBe(false);expect(available(host.querySelector('[aria-label="Keyboard shortcuts"]'))).toBe(false);
  canvas.setComposition({find:{visible:true},help:{visible:true},trace:{visible:true}});expect(available(host.querySelector('[data-workflow-trace]'))).toBe(true);expect(canvas.getSnapshot().nodes).toHaveLength(2);canvas.destroy();host.remove();
});

it.each(['open', 'closed'] as const)('returns focus when a control is hidden in a %s shadow root', mode => {
  const host = document.createElement('div'); document.body.append(host);
  const shadow = host.attachShadow({ mode });
  const container = document.createElement('div'); shadow.append(container);
  const canvas = createWorkflowCanvas(container, { nodes: [], edges: [] });
  try {
    const root = container.querySelector<HTMLElement>('.graphkit-canvas')!;
    const zoom = container.querySelector<HTMLButtonElement>('[aria-label="Zoom in"]')!;
    zoom.focus(); expect(shadow.activeElement).toBe(zoom);
    canvas.setComposition({ controls: { visible: false } });
    expect(shadow.activeElement).toBe(root);
  } finally { canvas.destroy(); host.remove(); }
});
