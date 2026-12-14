// @vitest-environment jsdom
import { expect, it } from 'vitest';
import { createWorkflowCanvas } from '../canvas.js';

function setup(options: Parameters<typeof createWorkflowCanvas>[2] = {}) {
  const host = document.createElement('div'); document.body.append(host);
  const nodes = ['a', 'b', 'c', 'd'].map((id, index) => ({ id, label: id, position: { x: index < 2 ? index * 120 : 1000 + index * 120, y: 0 }, width: 80, height: 50 }));
  const edges = [...Array.from({ length: 4 }, (_, i) => ({ id: `a${i}`, source: 'a', target: 'c' })), ...Array.from({ length: 4 }, (_, i) => ({ id: `b${i}`, source: 'b', target: 'd' }))];
  const canvas = createWorkflowCanvas(host, { nodes, edges }, { jumpThreshold: 100, ...options });
  const control = (edge: string) => host.querySelector<HTMLElement>(`[data-jump="${edge}"]`)!.closest<HTMLElement>('.graphkit-jump-controls')!;
  return { host, canvas, control, dispose() { canvas.destroy(); host.remove(); } };
}

it('selects the owner when opening its overflow disclosure', () => {
  const f = setup();
  try {
    f.control('a1').querySelector<HTMLButtonElement>('[data-jump-overflow]')!.click();
    expect(f.canvas.getSelectedNodes().map(node => node.id)).toEqual(['a']);
  } finally { f.dispose(); }
});

it('closes the previous node list when another node list opens', () => {
  const f = setup();
  try {
    const first = f.control('a1').querySelector<HTMLButtonElement>('[data-jump-overflow]')!;
    const second = f.control('b1').querySelector<HTMLButtonElement>('[data-jump-overflow]')!;
    first.click(); second.click();
    expect(first.getAttribute('aria-expanded')).toBe('false'); expect(second.getAttribute('aria-expanded')).toBe('true');
  } finally { f.dispose(); }
});

it.each(['defer', 'reject'] as const)('does not open while controlled owner selection is %s', decision => {
  const f = setup({ controlled: { nodes: true }, ...(decision === 'reject' ? { onChange: () => false } : {}) });
  try {
    let proposals = 0; const off = f.canvas.graphState.subscribeProposals(() => { proposals++; });
    const trigger = f.control('a1').querySelector<HTMLButtonElement>('[data-jump-overflow]')!; trigger.focus(); trigger.click();
    expect(f.canvas.getSelectedNodes()).toEqual([]); expect(proposals).toBe(decision === 'defer' ? 1 : 0); expect(trigger.getAttribute('aria-expanded')).toBe('false'); expect(document.activeElement).toBe(trigger); off();
  } finally { f.dispose(); }
});

it('opens only after a synchronous controlled host accepts the owner selection', () => {
  let f: ReturnType<typeof setup>;
  f = setup({ controlled: { nodes: true }, onChange(next) { f.canvas.setGraph(next); } });
  try {
    f.control('a1').querySelector<HTMLButtonElement>('[data-jump-overflow]')!.click();
    expect(f.canvas.getSelectedNodes().map(node => node.id)).toEqual(['a']);
    expect(f.control('a1').querySelector('[data-jump-overflow]')?.getAttribute('aria-expanded')).toBe('true');
  } finally { f.dispose(); }
});

it('does not open when a reentrant host selects a different node', () => {
  let f: ReturnType<typeof setup>;
  f = setup({ controlled: { nodes: true }, onChange(next) { f.canvas.setGraph({ ...next, nodes: next.nodes.map(node => ({ ...node, selected: node.id === 'b' })) }); } });
  try {
    f.control('a1').querySelector<HTMLButtonElement>('[data-jump-overflow]')!.click();
    expect(f.canvas.getSelectedNodes().map(node => node.id)).toEqual(['b']);
    expect(f.control('a1').querySelector('[data-jump-overflow]')?.getAttribute('aria-expanded')).toBe('false');
  } finally { f.dispose(); }
});
