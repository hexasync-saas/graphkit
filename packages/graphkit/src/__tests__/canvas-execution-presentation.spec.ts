// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { createWorkflowCanvas, type WorkflowCanvasNode } from '../canvas.js';

afterEach(() => document.body.replaceChildren());
const colors = [
  ['ranOk', '--bh-diagram-state-ran-ok', '--bh-diagram-ran-ok-fill', '', true],
  ['ranFailed', '--bh-diagram-fail-stroke', '--bh-diagram-fail-fill', '', true],
  ['neverReached', '--bh-diagram-unreached-stroke', '--bh-diagram-unreached-fill', '', false],
  ['branchNotTaken', '--bh-diagram-nottaken-stroke', '--bh-diagram-nottaken-fill', '6 3', false],
  ['reached', '--bh-diagram-log-reached', '', '', true],
  ['unfinished', '--bh-diagram-log-unfinished', '', '4 3', true],
] as const;

it.each(colors)('renders %s with Beehexa execution roles and independent selection', (state, stroke, fill, dash, focusedWidth) => {
  const host = document.createElement('div'); document.body.append(host);
  const node: WorkflowCanvasNode = { id: 'a', label: 'A', position: { x: 0, y: 0 }, width: 100, height: 70, shape: 'subroutine', selected: true, cardLook: { title: 'A', execution: { state, label: `Execution ${state}` } } };
  const canvas = createWorkflowCanvas(host, { nodes: [node], edges: [] }); const element = host.querySelector<HTMLElement>('[data-node-id="a"]')!; const outline = element.querySelector<SVGPathElement>('[data-node-shape]')!; const edge = element.querySelector<SVGPathElement>('[data-node-shape-edge]')!;
  expect(element.style.getPropertyValue('--graphkit-node-stroke')).toContain(stroke); if (fill) expect(element.style.getPropertyValue('--graphkit-node-fill')).toContain(fill); else expect(element.style.getPropertyValue('--graphkit-node-fill')).toBe('');
  expect(outline.style.strokeDasharray).toBe(dash); expect(outline.style.strokeWidth).toBe(focusedWidth ? 'var(--bh-border-width-focused)' : ''); expect(edge.style.strokeDasharray).toBe(state === 'unfinished' ? '4 3' : '');
  expect(element.style.boxShadow).toContain('selection'); expect(element.getAttribute('aria-label')).toContain(`Execution ${state}`);
  canvas.setGraph({ nodes: [{ ...node, cardLook: { title: 'A' } }], edges: [] }); expect(element.style.getPropertyValue('--graphkit-node-stroke')).toBe(''); expect(outline.style.strokeDasharray).toBe(''); canvas.destroy();
});


it('retains unfinished execution state and its dashed outline in PNG scene capture', async () => {
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 }, width: 100, height: 70, shape: 'subroutine', cardLook: { title: 'A', execution: { state: 'unfinished', label: 'Started, not finished' } } }], edges: [] });
  const rasterize = vi.fn(async (_svg: string) => new Blob(['png'], { type: 'image/png' })); await canvas.exportPng({ rasterize });
  const exported = new DOMParser().parseFromString(rasterize.mock.calls[0]![0], 'image/svg+xml'); expect(exported.querySelector('[data-execution-state="unfinished"]')?.textContent).toContain('Started, not finished');
  expect(exported.querySelector<SVGPathElement>('[data-node-shape]')?.style.strokeDasharray).toBe('4 3'); canvas.destroy();
});

it.each([['reached', '--bh-color-text', '2 4'], ['unfinished', '--bh-diagram-log-unfinished', '4 3'], ['failed', '--bh-diagram-fail-stroke', '2 4'], ['notTaken', '--bh-diagram-nottaken-stroke', '6 3']] as const)('keeps %s execution cues in canvas and export despite host styles', async (state, color, dash) => {
  const host = document.createElement('div'); document.body.append(host); host.style.setProperty('--graphkit-edge-execution-width', '7px');
  const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 }, width: 100, height: 70 }, { id: 'b', label: 'B', position: { x: 300, y: 0 }, width: 100, height: 70 }], edges: [{ id: 'e', source: 'a', target: 'b', tone: 'red', execution: state, style: { stroke: 'purple', strokeDasharray: '1 1', opacity: 0 } }] });
  try {
    const edge = host.querySelector<SVGPathElement>('[data-edge-id="e"]')!;
    const token = `var(--graphkit-edge-execution-${state}, var(${color}))`;
    expect(edge.style.stroke).toBe(token); expect(edge.style.opacity).toBe('1');
    const id = edge.getAttribute('marker-end')!.match(/^url\(#(.+)\)$/)![1]!;
    expect(host.querySelector(`marker[id="${id}"] path`)?.getAttribute('stroke')).toBe(token);
    let svg = '';
    await canvas.exportPng({ rasterize: async text => { svg = text; return new Blob(['png'], { type: 'image/png' }); } });
    const exported = new DOMParser().parseFromString(svg, 'image/svg+xml');
    const exportedEdge = exported.querySelector<SVGPathElement>('[data-edge-id="e"]')!;
    if (state !== 'notTaken') expect(exportedEdge.getAttribute('stroke-width')).toBe('var(--graphkit-edge-execution-width, var(--bh-border-width-focused, 2px))');
    expect(exportedEdge.style.stroke).toBe(token); expect(exportedEdge.style.strokeDasharray).toBe(state === 'unfinished' || state === 'notTaken' ? `var(--graphkit-edge-execution-${state}-dash, ${dash})` : `var(--graphkit-edge-tone-red-dash, ${dash})`); expect(exportedEdge.style.opacity).toBe('1');
    if (state === 'failed') expect(exported.querySelector('[data-edge-failure="e"]')?.getAttribute('stroke')).toBe('var(--graphkit-edge-failure-icon, var(--bh-color-icon-danger))');
    const exportedId = exportedEdge.getAttribute('marker-end')!.match(/^url\(#(.+)\)$/)![1]!;
    expect(exported.querySelector(`marker[id="${exportedId}"] path`)?.getAttribute('stroke')).toBe(token);
  } finally { canvas.destroy(); host.remove(); }
});

it('keeps the context width expression in exported edge styles', async () => {
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 } }, { id: 'b', label: 'B', position: { x: 300, y: 0 } }], edges: [{ id: 'e', source: 'a', target: 'b', context: true }] }, { jumps: false });
  try {
    let svg = ''; await canvas.exportPng({ rasterize: async text => { svg = text; return new Blob(['png'], { type: 'image/png' }); } });
    const edge = new DOMParser().parseFromString(svg, 'image/svg+xml').querySelector<SVGPathElement>('[data-edge-id="e"]')!;
    expect(edge.style.strokeWidth).toBe('var(--graphkit-edge-context-width, var(--bh-border-width-default, 1px))');
  } finally { canvas.destroy(); host.remove(); }
});
