// @vitest-environment jsdom
import { expect, it } from 'vitest';
import { createWorkflowCanvas } from '../index';

it('shows long non-main edges as accessible jump chips, reveals them and navigates back', () => {
  const host = document.createElement('div'); document.body.append(host);
  const graph = {
    nodes: [
      { id: 'a', label: 'A', position: { x: 0, y: 0 }, width: 100, height: 50 },
      { id: 'b', label: 'B', position: { x: 200, y: 0 }, width: 100, height: 50 },
      { id: 'c', label: 'C', position: { x: 1000, y: 0 }, width: 100, height: 50 },
    ],
    edges: [{ id: 'ab', source: 'a', target: 'b' }, { id: 'bc', source: 'b', target: 'c' }, { id: 'ac', source: 'a', target: 'c' }],
  };
  const canvas = createWorkflowCanvas(host, graph);
  const root = host.querySelector<HTMLElement>('.graphkit-canvas')!;
  Object.defineProperties(root, { clientWidth: { value: 800 }, clientHeight: { value: 600 } });
  const path = host.querySelector<SVGPathElement>('[data-edge-id="ac"]')!;
  const chip = host.querySelector<HTMLButtonElement>('[data-jump="ac"]')!;
  expect(chip.getAttribute('aria-label')).toContain('Jump to c');
  expect(path.style.display).toBe('none');
  chip.closest('.graphkit-jump-controls')!.dispatchEvent(new Event('pointerenter'));
  expect(path.style.display).toBe('');
  expect(Number(path.getAttribute('stroke-width'))).toBeGreaterThan(1.5);
  const before = canvas.getViewport();
  chip.click();
  expect(canvas.getViewport()).not.toEqual(before);
  root.querySelector<HTMLButtonElement>('[aria-label="Back"]')!.click();
  expect(canvas.getViewport()).toEqual(before);
  chip.focus();
  canvas.setGraph({ ...graph, edges: graph.edges.map((edge) => edge.id === 'ac' ? { ...edge, label: 'Updated' } : edge) });
  expect(host.querySelector('[data-jump="ac"]')?.getAttribute('aria-label')).toContain('Updated');
  expect(document.activeElement).toBe(host.querySelector('[data-jump="ac"]'));
  canvas.setGraph({ ...graph, edges: graph.edges.filter((edge) => edge.id !== 'ac') });
  expect(host.querySelector('[data-jump="ac"]')).toBeNull();
  canvas.destroy(); host.remove();
});

it('draws all edges when jumps are disabled and updates when toggled', () => {
  const host = document.createElement('div'); document.body.append(host);
  const graph = {
    nodes: [
      { id: 'a', label: 'A', position: { x: 0, y: 0 }, width: 100, height: 50 },
      { id: 'b', label: 'B', position: { x: 200, y: 0 }, width: 100, height: 50 },
      { id: 'c', label: 'C', position: { x: 1000, y: 0 }, width: 100, height: 50 },
    ],
    edges: [{ id: 'ab', source: 'a', target: 'b' }, { id: 'bc', source: 'b', target: 'c' }, { id: 'ac', source: 'a', target: 'c' }],
  };
  const canvas = createWorkflowCanvas(host, graph, { jumps: false });
  const path = () => host.querySelector<SVGPathElement>('[data-edge-id="ac"]')!;
  expect(path().style.display).toBe('');
  expect(host.querySelector('[data-jump]')).toBeNull();
  canvas.setJumpsEnabled(true);
  expect(path().style.display).toBe('none');
  expect(host.querySelector('[data-jump="ac"]')).not.toBeNull();
  canvas.setJumpsEnabled(false);
  expect(path().style.display).toBe('');
  expect(host.querySelector('[data-jump]')).toBeNull();
  canvas.destroy(); host.remove();
});

it('updates the host jump threshold without disabling graph operations', () => {
  const host=document.createElement('div');document.body.append(host);
  const canvas=createWorkflowCanvas(host,{nodes:[{id:'a',label:'A',position:{x:0,y:0},width:100,height:50},{id:'b',label:'B',position:{x:400,y:0},width:100,height:50}],edges:[{id:'ab',source:'a',target:'b'},{id:'ab2',source:'a',target:'b'}]},{jumpThreshold:1000});
  expect(host.querySelector('[data-jump="ab2"]')).toBeNull();canvas.setJumpThreshold(100);
  expect(host.querySelector('[data-jump="ab2"]')).not.toBeNull();canvas.setJumpThreshold(1000);expect(host.querySelector('[data-jump="ab2"]')).toBeNull();canvas.destroy();host.remove();
});

it('keeps jump controls screen-sized across viewport zoom without remounting their focused button', () => {
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, {nodes:[{id:'a',label:'A',position:{x:0,y:0},width:100,height:50},{id:'b',label:'B',position:{x:200,y:0},width:100,height:50},{id:'c',label:'C',position:{x:1000,y:0},width:100,height:50}], edges:[{id:'ab',source:'a',target:'b'},{id:'bc',source:'b',target:'c'},{id:'ac',source:'a',target:'c'}]});
  try {
    const button = host.querySelector<HTMLButtonElement>('[data-jump="ac"]')!; const jumpHost = button.closest<HTMLElement>('[data-workflow-jump-host]')!;
    button.focus(); canvas.setViewport({x:0,y:0,zoom:2});
    expect(jumpHost.style.transform).toBe('scale(0.5)'); expect(jumpHost.style.transformOrigin).toBe('0px 0px'); expect(document.activeElement).toBe(button);
    canvas.setViewport({x:0,y:0,zoom:.5}); expect(jumpHost.style.transform).toBe('scale(2)'); expect(document.activeElement).toBe(button);
  } finally { canvas.destroy(); host.remove(); }
});

it('updates only the affected jump swatches for hover and preview without replacing focused buttons', () => {
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: [
    { id: 'a', label: 'A', position: { x: 0, y: 0 }, width: 100, height: 50 },
    { id: 'b', label: 'B', position: { x: 200, y: 0 }, width: 100, height: 50 },
    { id: 'c', label: 'C', position: { x: 1000, y: 0 }, width: 100, height: 50 },
  ], edges: [{ id: 'ab', source: 'a', target: 'b' }, { id: 'bc', source: 'b', target: 'c' }, { id: 'ac', source: 'a', target: 'c', tone: 'red', variant: 'failure' }] });
  try {
    const button = host.querySelector<HTMLButtonElement>('[data-jump="ac"][data-jump-direction="outgoing"]')!;
    const line = () => button.querySelector('[data-jump-swatch] path')!;
    expect(line().getAttribute('stroke-width')).toBe('1.5'); expect(line().getAttribute('opacity')).toBe('0.55');
    host.querySelector('[data-node-id="a"]')!.dispatchEvent(new Event('pointerenter'));
    expect(line().getAttribute('stroke-width')).toBe('2.25'); expect(line().getAttribute('opacity')).toBe('1');
    host.querySelector('[data-node-id="a"]')!.dispatchEvent(new Event('pointerleave'));
    expect(line().getAttribute('stroke-width')).toBe('1.5');
    button.focus(); expect(document.activeElement).toBe(button);
    host.querySelector('[data-node-id="b"]')!.dispatchEvent(new Event('pointerenter'));
    expect(host.querySelector('[data-jump="ac"][data-jump-direction="outgoing"]')).toBe(button); expect(document.activeElement).toBe(button);
    canvas.previewNode('a'); expect(line().getAttribute('stroke-width')).toBe('2.25');
    canvas.previewNode(null); expect(line().getAttribute('stroke-width')).toBe('1.5');
  } finally { canvas.destroy(); host.remove(); }
});

it('keeps hover emphasis through jump text updates and subsequent trace updates', () => {
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: [
    { id: 'a', label: 'A', position: { x: 0, y: 0 }, width: 100, height: 50 },
    { id: 'b', label: 'B', position: { x: 200, y: 0 }, width: 100, height: 50 },
    { id: 'c', label: 'C', position: { x: 1000, y: 0 }, width: 100, height: 50 },
  ], edges: [{ id: 'ab', source: 'a', target: 'b' }, { id: 'bc', source: 'b', target: 'c' }, { id: 'ac', source: 'a', target: 'c', tone: 'red' }] });
  try {
    const width = () => host.querySelector('[data-jump="ac"] [data-jump-swatch] path')?.getAttribute('stroke-width');
    host.querySelector('[data-node-id="a"]')!.dispatchEvent(new Event('pointerenter')); expect(width()).toBe('2.25');
    canvas.setTexts({ jumps: { back: 'Quay lại' } }); expect(width()).toBe('2.25');
    canvas.trace('a', { direction: 'out', depth: 1 }); expect(width()).toBe('2.25'); canvas.clearTrace(); expect(width()).toBe('2.25');
    host.querySelector('[data-node-id="a"]')!.dispatchEvent(new Event('pointerleave')); expect(width()).toBe('1.5');
  } finally { canvas.destroy(); host.remove(); }
});
