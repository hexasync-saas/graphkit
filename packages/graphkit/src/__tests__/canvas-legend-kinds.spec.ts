// @vitest-environment jsdom
import { expect, it, vi } from 'vitest';
import { createWorkflowCanvas } from '../canvas.js';
import type { LegendKind } from '../legend.js';

type LegendKindsCanvas = { setLegendKinds(kinds: readonly LegendKind[]): void };

it('shows host legend kinds in order and keeps them through controlled graph updates', () => {
  const host = document.createElement('div'); document.body.append(host); const onChange = vi.fn();
  const kinds: LegendKind[] = [{ kind: 'input', label: 'Input', shape: 'diamond' }, { kind: 'action', label: 'Action', shape: 'stadium' }];
  const options = { controlled: { nodes: true }, onChange, legendKinds: kinds } as unknown as Parameters<typeof createWorkflowCanvas>[2];
  const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 } }], edges: [] }, options);
  try {
    host.querySelector<HTMLButtonElement>('button[aria-label="Legend"]')!.click();
    const legend = host.querySelector<HTMLElement>('.graphkit-legend')!;
    expect(legend.hidden).toBe(false); expect(legend.textContent).toContain('Input'); expect(legend.textContent).toContain('Action');
    expect(legend.textContent!.indexOf('Input')).toBeLessThan(legend.textContent!.indexOf('Action'));
    expect(legend.querySelector('.graphkit-legend-kind--input svg path')).not.toBeNull();
    const original = canvas.getSnapshot(); canvas.graphState.updateNode('a', { label: 'Proposed' });
    expect(onChange).toHaveBeenCalled(); expect(canvas.getSnapshot()).toEqual(original); expect(legend.textContent).toContain('Input');
    canvas.setGraph({ ...original, nodes: original.nodes.map(node => ({ ...node, label: 'Accepted' })) }); expect(legend.textContent).toContain('Action');
  } finally { canvas.destroy(); host.remove(); }
});

it('updates kinds without losing close-button focus, selection or viewport and removes host icons on cleanup', () => {
  const host = document.createElement('div'); document.body.append(host); const icons: HTMLElement[] = [];
  const icon = () => { const value = document.createElement('span'); value.dataset.hostLegendIcon = ''; icons.push(value); return value; };
  const options = { legendKinds: [{ kind: 'old', label: 'Old kind', icon }] } as unknown as Parameters<typeof createWorkflowCanvas>[2];
  const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'A', selected: true, position: { x: 0, y: 0 } }], edges: [] }, options);
  try {
    host.querySelector<HTMLButtonElement>('button[aria-label="Legend"]')!.click(); const legend = host.querySelector<HTMLElement>('.graphkit-legend')!;
    const close = legend.querySelector<HTMLButtonElement>('button[aria-label="Close legend"]')!; close.focus();
    const before = canvas.getSnapshot(); const viewport = canvas.getViewport(); expect(icons.length).toBeGreaterThan(0); const previousIcon = icons.at(-1)!; expect(previousIcon.isConnected).toBe(true);
    (canvas as unknown as LegendKindsCanvas).setLegendKinds([{ kind: 'new', label: 'New kind', shape: 'diamond' }]);
    expect(legend.textContent).toContain('New kind'); expect(legend.textContent).not.toContain('Old kind');
    expect(document.activeElement).toBe(legend.querySelector('button[aria-label="Close legend"]')); expect(previousIcon.isConnected).toBe(false);
    expect(canvas.getSnapshot()).toEqual(before); expect(canvas.getViewport()).toEqual(viewport);
    (canvas as unknown as LegendKindsCanvas).setLegendKinds([]); expect(legend.textContent).not.toContain('New kind');
  } finally { canvas.destroy(); expect(icons.every(icon => !icon.isConnected)).toBe(true); host.remove(); }
});

it('snapshots host kind arrays and records across unrelated graph and locale updates', () => {
  const host = document.createElement('div'); document.body.append(host);
  const initial: LegendKind[] = [{ kind: 'old', label: 'Original', shape: 'diamond' }];
  const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 } }], edges: [] }, { legendKinds: initial } as unknown as Parameters<typeof createWorkflowCanvas>[2]);
  try {
    host.querySelector<HTMLButtonElement>('button[aria-label="Legend"]')!.click();
    initial[0]!.label = 'Changed outside'; initial.push({ kind: 'extra', label: 'Extra' });
    canvas.setTexts({ legend: { title: 'Chú giải', kinds: 'Loại' } });
    const legend = host.querySelector<HTMLElement>('.graphkit-legend')!;
    expect(legend.textContent).toContain('Original'); expect(legend.textContent).not.toContain('Changed outside'); expect(legend.textContent).not.toContain('Extra'); expect(legend.textContent).toContain('Loại');
    const updated: LegendKind[] = [{ kind: 'new', label: 'New' }]; (canvas as unknown as LegendKindsCanvas).setLegendKinds(updated);
    updated[0]!.label = 'Mutated'; updated.length = 0;
    const graph = canvas.getSnapshot(); canvas.setGraph({ ...graph, nodes: graph.nodes.map(node => ({ ...node, label: 'Changed graph' })) });
    expect(legend.textContent).toContain('New'); expect(legend.textContent).not.toContain('Mutated');
  } finally { canvas.destroy(); host.remove(); }
});

it('does not overwrite a newer reentrant legend update from an icon factory', () => {
  const host = document.createElement('div'); document.body.append(host); let canvas!: ReturnType<typeof createWorkflowCanvas>; let mutate = false;
  const icon = () => { if (mutate) { mutate = false; (canvas as unknown as LegendKindsCanvas).setLegendKinds([{ kind: 'new', label: 'Newer' }]); } return document.createElement('span'); };
  canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 } }], edges: [] }, { legendKinds: [{ kind: 'old', label: 'Old', icon }] } as unknown as Parameters<typeof createWorkflowCanvas>[2]);
  try {
    host.querySelector<HTMLButtonElement>('button[aria-label="Legend"]')!.click(); mutate = true;
    canvas.setTexts({ legend: { title: 'Updated legend' } });
    const legend = host.querySelector<HTMLElement>('.graphkit-legend')!;
    expect(legend.textContent).toContain('Newer'); expect(legend.textContent).not.toContain('Old');
  } finally { canvas.destroy(); host.remove(); }
});

it('keeps a reentrant legend update when a controlled graph proposal is rejected', () => {
  const host = document.createElement('div'); document.body.append(host); let canvas!: ReturnType<typeof createWorkflowCanvas>;
  const options = { controlled: { nodes: true }, legendKinds: [{ kind: 'a', label: 'Initial' }], onChange() { (canvas as unknown as LegendKindsCanvas).setLegendKinds([{ kind: 'b', label: 'Replacement' }]); return false; } } as unknown as Parameters<typeof createWorkflowCanvas>[2];
  canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 } }], edges: [] }, options);
  try {
    host.querySelector<HTMLButtonElement>('button[aria-label="Legend"]')!.click(); const before = canvas.getSnapshot(); canvas.graphState.updateNode('a', { label: 'Rejected' });
    expect(canvas.getSnapshot()).toEqual(before); expect(host.querySelector('.graphkit-legend')!.textContent).toContain('Replacement');
  } finally { canvas.destroy(); host.remove(); }
});

it('rejects invalid kinds and failed icon updates without changing the committed legend', () => {
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: [], edges: [] }, { legendKinds: [{ kind: 'a', label: 'Original' }] });
  try {
    expect(() => canvas.setLegendKinds([{ kind: 'broken', label: 'Broken', icon() { throw new Error('icon failed'); } }])).toThrow('icon failed');
    expect(() => canvas.setLegendKinds([{ kind: 'bad', label: 1 } as unknown as LegendKind])).toThrow('Invalid legend kind');
    canvas.setTexts({ legend: { title: 'Localized' } });
    expect(host.querySelector('.graphkit-legend')!.textContent).toContain('Original');
  } finally { canvas.destroy(); host.remove(); }
});

it('rejects invalid legend icon renderers at the canvas boundary', () => {
  const host=document.createElement('div');document.body.append(host);
  expect(()=>createWorkflowCanvas(host,{nodes:[],edges:[]},{legendKinds:[{kind:'bad',label:'Bad',renderIcon:42 as never}]})).toThrow(/legend kind/i);
  host.remove();
});
