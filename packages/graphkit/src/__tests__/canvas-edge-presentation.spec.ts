// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { createWorkflowCanvas } from '../canvas.js';
import { createWorkflowBuiltinRouteResolver, type WorkflowBuiltinEdgeType } from '../edge-presentation.js';
import { routeEdges } from '../routing/index.js';

const nodes = [{ id: 'a', label: 'A', position: { x: 0, y: 0 }, width: 100, height: 60 }, { id: 'b', label: 'B', position: { x: 400, y: 130 }, width: 100, height: 60 }];
const rects = nodes.map(node => ({ id: node.id, x: node.position.x, y: node.position.y, w: node.width, h: node.height }));
const mount = (edges: { id: string; source: string; target: string; type?: string; [key: string]: unknown }[], graphNodes = nodes) => {
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: graphNodes, edges }, { jumps: false });
  return { host, canvas, close() { canvas.destroy(); host.remove(); } };
};
const marker = (host: HTMLElement, path: Element, attribute: 'marker-start' | 'marker-end') => {
  const id = path.getAttribute(attribute)?.match(/^url\(#(.+)\)$/)?.[1];
  return id ? Array.from(host.querySelectorAll('marker')).find(item => item.id === id) : undefined;
};

describe('canvas edge presentation', () => {
  it.each(['straight', 'bezier', 'simplebezier', 'step', 'smoothstep'] as const)('renders %s geometry and label using the routed endpoints', (type: WorkflowBuiltinEdgeType) => {
    const edge = { id: 'ab', source: 'a', target: 'b', type, label: 'Route' };
    const base = routeEdges(rects, [edge]).get('ab')!;
    const expected = createWorkflowBuiltinRouteResolver(rects)(type, base, 'a', 'b');
    const { host, close } = mount([edge]);
    try {
      expect(host.querySelector('[data-edge-id="ab"]')?.getAttribute('d')).toBe(expected.path);
      expect(host.querySelector('[data-edge-hit="ab"]')?.getAttribute('d')).toBe(expected.path);
      const label = host.querySelector('[data-edge-label="ab"]')!;
      expect(label.textContent).toBe('Route'); expect(Number(label.getAttribute('x'))).toBeCloseTo(expected.label.x); expect(Number(label.getAttribute('y'))).toBeCloseTo(expected.label.y);
    } finally { close(); }
  });
  it('combines possible, context, authored failure and execution in the rendered and accessible connection', () => {
    const { host, close } = mount([{ id: 'ab', source: 'a', target: 'b', label: 'Branch', possible: true, context: true, variant: 'failure', execution: 'unfinished', selected: true }]);
    try {
      const path = host.querySelector('[data-edge-id="ab"]')!; const hit = host.querySelector('[data-edge-hit="ab"]')!;
      expect(path.getAttribute('stroke-dasharray')).toBe('var(--graphkit-edge-execution-unfinished-dash, 4 3)');
      expect(path.getAttribute('stroke-width')).toBe('calc(var(--graphkit-edge-execution-width, var(--bh-border-width-focused, 2px)) + 1.5px)');
      expect(marker(host, path, 'marker-start')).toBeDefined();
      const end = marker(host, path, 'marker-end'); expect(end).toBeDefined();
      expect(end!.querySelector('[fill="none"]')).not.toBeNull();
      const name = `${hit.getAttribute('aria-label')} ${path.getAttribute('aria-label')}`.toLowerCase();
      for (const part of ['branch', 'possible', 'context', 'failure', 'unfinished']) expect(name).toContain(part);
      expect(host.querySelector('[data-edge-failure="ab"]')).not.toBeNull();
      expect(host.querySelector('[data-edge-id="ab"] animate, [data-edge-id="ab"] animateMotion')).toBeNull();
      expect((path as SVGElement).style.animationName).toBeFalsy();
    } finally { close(); }
  });
  it('updates arrow ink for selection and trace and restores it after clearing trace', () => {
    const { host, canvas, close } = mount([{ id: 'ab', source: 'a', target: 'b', selected: true }]);
    const check = () => { const path = host.querySelector('[data-edge-id="ab"]')!; const end = marker(host, path, 'marker-end'); expect(end).toBeDefined(); expect(end!.querySelector('path')?.getAttribute('fill')).toBe(path.getAttribute('stroke')); };
    try {
      check(); canvas.graphState.updateEdge('ab', { selected: false });
      canvas.trace('a', { direction: 'out', depth: 1 }); check(); canvas.clearTrace(); check();
    } finally { close(); }
  });
  it.each([
    ['reached', 'none', 'var(--graphkit-edge-execution-reached, var(--bh-color-text))'],
    ['unfinished', 'var(--graphkit-edge-execution-unfinished-dash, 4 3)', 'var(--graphkit-edge-execution-unfinished, var(--bh-diagram-log-unfinished))'],
    ['failed', 'none', 'var(--graphkit-edge-execution-failed, var(--bh-diagram-fail-stroke))'],
    ['notTaken', 'var(--graphkit-edge-execution-notTaken-dash, 6 3)', 'var(--graphkit-edge-execution-notTaken, var(--bh-diagram-nottaken-stroke))'],
  ])('renders execution state %s without animation and with an accessible name', (execution, dash, stroke) => {
    const { host, close } = mount([{ id: 'ab', source: 'a', target: 'b', execution }]);
    try {
      const path = host.querySelector<SVGPathElement>('[data-edge-id="ab"]')!;
      expect(path.getAttribute('stroke-dasharray') ?? 'none').toBe(dash); expect(path.getAttribute('stroke')).toBe(stroke);
      const name = `${path.getAttribute('aria-label')} ${host.querySelector('[data-edge-hit="ab"]')?.getAttribute('aria-label')}`;
      expect(name).toContain(execution); expect(path.style.animationName).toBeFalsy();
    } finally { close(); }
  });
  it('keeps parallel self-loop lanes and reports obstacles for a straight edge', () => {
    const graphNodes = [...nodes, { id: 'wall', label: 'Wall', position: { x: 220, y: 40 }, width: 100, height: 110 }];
    const { host, close } = mount([{ id: 'ab', source: 'a', target: 'b', type: 'straight' }, { id: 'loop1', source: 'a', target: 'a', type: 'step' }, { id: 'loop2', source: 'a', target: 'a', type: 'straight' }], graphNodes);
    try {
      expect(host.querySelector('[data-edge-id="ab"]')?.getAttribute('data-route-clear')).toBe('false');
      const one = host.querySelector('[data-edge-id="loop1"]')?.getAttribute('d'); const two = host.querySelector('[data-edge-id="loop2"]')?.getAttribute('d');
      expect(one).toBeTruthy(); expect(two).toBeTruthy(); expect(one).not.toBe(two);
    } finally { close(); }
  });
});

it('renders semantic fields supplied through legacy data and lets explicit fields override them', () => {
  const {host,canvas,close}=mount([{id:'ab',source:'a',target:'b',data:{label:'Legacy',possible:true,context:true,variant:'failure',execution:'failed'}}]);
  try {
    const hit=host.querySelector('[data-edge-hit=ab]')!;expect(hit.getAttribute('aria-label')).toContain('Legacy');expect(hit.getAttribute('aria-label')).toContain('possible');expect(hit.getAttribute('aria-label')).toContain('failed');expect(host.querySelector('[data-edge-label=ab]')?.textContent).toBe('Legacy');
    canvas.graphState.updateEdge('ab',{possible:false,variant:'default'});expect(hit.getAttribute('aria-label')).not.toContain('possible');
  } finally {close();}
});

it('highlights incident edges on hover and preserves trace and selection priority', () => {
  const graphNodes = [...nodes, { id: 'c', label: 'C', position: { x: 800, y: 0 }, width: 100, height: 60 }, { id: 'd', label: 'D', position: { x: 1200, y: 0 }, width: 100, height: 60 }];
  const { host, canvas, close } = mount([{ id: 'ab', source: 'a', target: 'b' }, { id: 'cd', source: 'c', target: 'd' }], graphNodes);
  const path = (id: string) => host.querySelector<SVGElement>(`[data-edge-id=${id}]`)!;
  const a = host.querySelector<HTMLElement>('[data-node-id=a]')!;
  a.dispatchEvent(new Event('pointerenter')); expect(path('cd').style.opacity).toBe('0.18'); expect(Number(path('ab').getAttribute('stroke-width'))).toBeGreaterThan(1);
  a.dispatchEvent(new Event('pointerleave')); expect(path('cd').style.opacity).toBe('');
  canvas.trace('c', { direction: 'out', depth: 1 }); a.dispatchEvent(new Event('pointerenter'));
  expect(path('ab').style.opacity).toBe(''); expect(path('cd').style.opacity).toBe(''); close();
});

it('previews a node and its connections without changing selection or viewport', () => {
  const graphNodes = [...nodes, { id: 'c', label: 'C', position: { x: 800, y: 0 }, width: 100, height: 60 }, { id: 'd', label: 'D', position: { x: 1200, y: 0 }, width: 100, height: 60 }];
  const { host, canvas, close } = mount([{ id: 'ab', source: 'a', target: 'b' }, { id: 'cd', source: 'c', target: 'd' }], graphNodes);
  const path = host.querySelector<SVGElement>('[data-edge-id=cd]')!; const before=canvas.getViewport();
  expect(canvas.previewNode('a')).toBe(true); expect(path.style.opacity).toBe('0.18'); expect(canvas.getSelectedNodes()).toEqual([]); expect(canvas.getViewport()).toEqual(before);
  canvas.previewNode(null); expect(path.style.opacity).toBe(''); close();
});

it('keeps dynamically created failure marks in the same stacking group as the edge', () => {
  const { host, canvas, close } = mount([{ id: 'ab', source: 'a', target: 'b' }]);
  try {
    expect(host.querySelector('[data-edge-failure=ab]')).toBeNull();
    canvas.graphState.updateEdge('ab', { execution: 'failed' });
    canvas.trace('a', { direction: 'out', depth: 1 });
    const path = host.querySelector('[data-edge-id=ab]')!; const mark = host.querySelector('[data-edge-failure=ab]')!;
    expect(mark.parentElement).toBe(path.parentElement); expect(path.closest('[data-workflow-edge-layer]')).not.toBeNull();
    canvas.trace('a', { direction: 'out', depth: 1 }); expect(mark.parentElement).toBe(path.parentElement);
  } finally { close(); }
});

it('renders built-in generic edge tone and arrow marker without host palette configuration', () => {
  const {host,close}=mount([{id:'ab',source:'a',target:'b',tone:'red',variant:'failure'}]);
  try {const path=host.querySelector<SVGElement>('[data-edge-id=ab]')!;expect(path.getAttribute('stroke')).toBe('var(--graphkit-edge-tone-red, var(--bh-color-red-9))');expect(path.getAttribute('stroke-dasharray')).toBe('var(--graphkit-edge-tone-red-dash, 2 4)');expect(path.style.opacity).toBe('0.55');expect(host.querySelector('[data-edge-failure=ab]')).not.toBeNull();expect(marker(host,path,'marker-end')?.querySelector('path')?.getAttribute('fill')).toBe('var(--graphkit-edge-tone-red, var(--bh-color-red-9))');}
  finally {close();}
});

it('keeps failed edge ink and marker while painting focus separately and clearing it on blur', () => {
  const { host, canvas, close } = mount([{ id: 'ab', source: 'a', target: 'b', execution: 'failed', selected: true }]);
  try {
    const path = host.querySelector<SVGPathElement>('[data-edge-id="ab"]')!; const hit = host.querySelector<SVGElement>('[data-edge-hit="ab"]')!;
    const originalWidth = hit.getAttribute('stroke-width'); hit.focus();
    const ring = host.querySelector<SVGPathElement>('[data-edge-focus="ab"]')!;
    expect(ring?.getAttribute('stroke')).toBe('var(--bh-color-border-focus)'); expect(ring.style.pointerEvents).toBe('none');
    expect(path.getAttribute('stroke')).toBe('var(--graphkit-edge-execution-failed, var(--bh-diagram-fail-stroke))'); expect(host.querySelector('[data-edge-failure="ab"]')?.getAttribute('stroke')).toBe('var(--graphkit-edge-failure-icon, var(--bh-color-icon-danger))');
    expect(marker(host, path, 'marker-end')?.querySelector('path')?.getAttribute('fill')).toBe('var(--graphkit-edge-execution-failed, var(--bh-diagram-fail-stroke))'); expect(hit.getAttribute('stroke-width')).toBe(originalWidth);
    canvas.graphState.updateEdge('ab', { label: 'Updated' }); expect(host.querySelector('[data-edge-focus="ab"]')).not.toBeNull(); expect(document.activeElement).toBe(hit);
    hit.blur(); expect(host.querySelector('[data-edge-focus="ab"]')).toBeNull(); expect(path.getAttribute('stroke')).toBe('var(--graphkit-edge-execution-failed, var(--bh-diagram-fail-stroke))');
  } finally { close(); }
});

it('does not change resting context width on focus', () => {
  const { host, close } = mount([{ id: 'ab', source: 'a', target: 'b', context: true }]);
  try { const path = host.querySelector<SVGPathElement>('[data-edge-id="ab"]')!; const hit = host.querySelector<SVGElement>('[data-edge-hit="ab"]')!;
    expect(path.getAttribute('stroke-width')).toBe('var(--graphkit-edge-context-width, var(--bh-border-width-default, 1px))'); hit.focus(); expect(path.getAttribute('stroke-width')).toBe('var(--graphkit-edge-context-width, var(--bh-border-width-default, 1px))'); expect(host.querySelector('[data-edge-focus="ab"]')).not.toBeNull();
  } finally { close(); }
});

it('excludes the temporary focus path and mask from PNG while keeping the live focus', async () => {
  const { host, canvas, close } = mount([{ id: 'ab', source: 'a', target: 'b', execution: 'failed' }]);
  try { const hit = host.querySelector<SVGElement>('[data-edge-hit="ab"]')!; hit.focus(); let scene = '';
    await canvas.exportPng({ rasterize: async svg => { scene = svg; return new Blob(['png'], { type: 'image/png' }); } });
    expect(scene).not.toContain('data-edge-focus'); expect(host.querySelector('[data-edge-focus="ab"]')).not.toBeNull(); expect(document.activeElement).toBe(hit);
  } finally { close(); }
});

it('does not rewrite an unchanged focus ring on pan, while applying zoom, style and route changes', async () => {
  const { host, canvas, close } = mount([{ id: 'ab', source: 'a', target: 'b' }]);
  try {
    canvas.setViewport({ x: 0, y: 0, zoom: 1 });
    host.querySelector<SVGElement>('[data-edge-hit="ab"]')!.focus();
    const focus = host.querySelector<SVGPathElement>('[data-edge-focus="ab"]')!;
    const mask = host.querySelector<SVGMaskElement>('[data-edge-focus-mask="ab"]')!;
    focus.style.strokeWidth = '6px'; canvas.setViewport({ x: 1, y: 0, zoom: 1 });
    const records: MutationRecord[] = []; const observer = new MutationObserver(items => records.push(...items));
    observer.observe(focus, { attributes: true }); observer.observe(mask, { attributes: true, subtree: true });
    canvas.setViewport({ x: 2, y: 0, zoom: 1 }); await Promise.resolve();
    expect(records).toHaveLength(0);
    canvas.setViewport({ x: 2, y: 0, zoom: 2 }); await Promise.resolve();
    expect(records.some(record => record.attributeName === 'stroke-width')).toBe(true);
    const width = Number(mask.getAttribute('width')); focus.style.strokeWidth = '20px'; records.length = 0;
    canvas.setViewport({ x: 3, y: 0, zoom: 2 }); await Promise.resolve();
    expect(Number(mask.getAttribute('width'))).toBeGreaterThan(width);
    const before = mask.getAttribute('width'); canvas.graphState.updateNode('b', { position: { x: 600, y: 130 } });
    expect(mask.getAttribute('width')).not.toBe(before); observer.disconnect();
  } finally { close(); }
});
