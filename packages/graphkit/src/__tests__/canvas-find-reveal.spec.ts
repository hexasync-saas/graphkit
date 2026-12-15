// @vitest-environment jsdom
import { expect, it, vi } from 'vitest';
import { createWorkflowCanvas, type WorkflowCanvasGraph, type WorkflowCanvasNode } from '../canvas.js';

function setup(reveal?: (node: Readonly<WorkflowCanvasNode>) => 'committed' | 'proposed' | 'cancelled' | Promise<'committed' | 'proposed' | 'cancelled'>, controlled = false) {
  const host = document.createElement('div'); document.body.append(host); const errors: string[] = [];
  let canvas!: ReturnType<typeof createWorkflowCanvas>;
  const options: NonNullable<Parameters<typeof createWorkflowCanvas>[2]> = { controlled: { nodes: controlled }, onChange: (next: WorkflowCanvasGraph) => { if (controlled && canvas) canvas.setGraph(next); }, findReveal: reveal, onDiagnostic: (item: { code: string }) => errors.push(item.code) };
  canvas = createWorkflowCanvas(host, { nodes: [
    { id: 'visible', label: 'Visible', position: { x: 0, y: 0 } },
    { id: 'hidden', label: 'Hidden', position: { x: 200, y: 0 }, hidden: true },
    { id: 'g', label: 'Group', position: { x: 400, y: 0 }, group: { expanded: false } },
    { id: 'child', label: 'Collapsed child', parentId: 'g', position: { x: 10, y: 10 } },
  ], edges: [] }, options);
  canvas.setFindOpen(true);
  const input = host.querySelector<HTMLInputElement>('[data-workflow-find] input')!;
  const query = (text: string) => { input.value = text; input.dispatchEvent(new Event('input', { bubbles: true })); };
  const enter = () => input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
  return { host, canvas, input, query, enter, errors, dispose() { canvas.destroy(); host.remove(); } };
}

it('shows a hidden result as unavailable when no host reveal is configured', () => {
  const f = setup();
  try {
    f.query('hidden'); const row = f.host.querySelector<HTMLElement>('[data-workflow-find] [role="option"]')!;
    expect(row).not.toBeNull(); expect(row.textContent).toContain('Hidden'); expect(row.getAttribute('aria-disabled')).toBe('true');
    f.enter(); expect(f.host.querySelector<HTMLElement>('[data-workflow-find]')!.hidden).toBe(false);
    expect(f.canvas.getSelectedNodes()).toEqual([]); expect(document.activeElement).toBe(f.input);
    f.query('collapsed child'); expect(f.host.querySelector('[data-workflow-find] [role="option"]')).toBeNull();
  } finally { f.dispose(); }
});

it.each(['proposed', 'cancelled'] as const)('keeps find open and graph unchanged when host reveal is %s', async outcome => {
  const reveal = vi.fn(async () => outcome); const f = setup(reveal);
  try {
    const before = f.canvas.getSnapshot(); f.query('hidden');
    expect(f.host.querySelector('[data-workflow-find] [role="option"]')?.getAttribute('aria-disabled')).not.toBe('true');
    f.enter(); await vi.waitFor(() => expect(reveal).toHaveBeenCalledOnce());
    expect(f.canvas.getSnapshot()).toEqual(before); expect(f.host.querySelector<HTMLElement>('[data-workflow-find]')!.hidden).toBe(false); expect(document.activeElement).toBe(f.input);
  } finally { f.dispose(); }
});

it('selects and focuses only after a controlled host actually reveals the node', async () => {
  let f: ReturnType<typeof setup>;
  f = setup(async node => { const before = f.canvas.getSnapshot(); f.canvas.setGraph({ ...before, nodes: before.nodes.map(item => item.id === node.id ? { ...item, hidden: false } : item) }); return 'committed' as const; }, true);
  try {
    f.query('hidden'); f.enter();
    await vi.waitFor(() => expect(f.canvas.getSelectedNodes().map(node => node.id)).toEqual(['hidden']));
    expect(f.host.querySelector<HTMLElement>('[data-workflow-find]')!.hidden).toBe(true);
    expect(document.activeElement).toBe(f.host.querySelector('[data-node-id="hidden"]'));
  } finally { f.dispose(); }
});

it('reports a false committed reveal and keeps find open', async () => {
  const f = setup(async () => 'committed' as const);
  try {
    f.query('hidden'); f.enter(); await vi.waitFor(() => expect(f.errors).toContain('FIND_REVEAL_FAILED'));
    expect(f.canvas.getSelectedNodes()).toEqual([]); expect(f.host.querySelector<HTMLElement>('[data-workflow-find]')!.hidden).toBe(false);
  } finally { f.dispose(); }
});

it('reports an asynchronous reveal error without closing find', async () => {
  const f = setup(async () => { throw new Error('reveal failed'); });
  try { f.query('hidden'); f.enter(); await vi.waitFor(() => expect(f.errors).toContain('FIND_REVEAL_FAILED')); expect(f.host.querySelector<HTMLElement>('[data-workflow-find]')!.hidden).toBe(false); }
  finally { f.dispose(); }
});

it.each(['close', 'query', 'destroy'] as const)('ignores a stale reveal rejection after %s', async action => {
  let reject!: (error: Error) => void; const f = setup(() => new Promise((_resolve, fail) => { reject = fail; }));
  try {
    f.query('hidden'); f.enter();
    if (action === 'close') f.canvas.setFindOpen(false);
    else if (action === 'query') f.query('visible');
    else f.canvas.destroy();
    reject(new Error('stale reveal')); await Promise.resolve(); await Promise.resolve();
    expect(f.errors).not.toContain('FIND_REVEAL_FAILED');
    if (action !== 'destroy') expect(f.canvas.getSelectedNodes()).toEqual([]);
  } finally { f.dispose(); }
});

it('does not focus a late reveal after the user closed find', async () => {
  let complete!: (outcome: 'committed') => void;
  const f = setup(() => new Promise(resolve => { complete = resolve; }));
  try {
    f.query('hidden'); f.enter(); await vi.waitFor(() => expect(complete).toBeTypeOf('function'));
    f.canvas.setFindOpen(false); const graph = f.canvas.getSnapshot();
    f.canvas.setGraph({ ...graph, nodes: graph.nodes.map(node => node.id === 'hidden' ? { ...node, hidden: false } : node) });
    complete('committed'); await Promise.resolve(); await Promise.resolve();
    expect(f.canvas.getSelectedNodes()).toEqual([]); expect(f.host.querySelector<HTMLElement>('[data-workflow-find]')!.hidden).toBe(true);
  } finally { f.dispose(); }
});

it('keeps the find input focused when a controlled host rejects the revealed node selection', async () => {
  const host = document.createElement('div'); document.body.append(host); let canvas!: ReturnType<typeof createWorkflowCanvas>;
  const options: NonNullable<Parameters<typeof createWorkflowCanvas>[2]> = { controlled: { nodes: true }, onChange: () => false, findReveal: async (node: Readonly<WorkflowCanvasNode>) => {
    const graph = canvas.getSnapshot(); canvas.setGraph({ ...graph, nodes: graph.nodes.map(item => item.id === node.id ? { ...item, hidden: false } : item) }); return 'committed' as const;
  } };
  canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'Hidden', position: { x: 0, y: 0 }, hidden: true }], edges: [] }, options);
  try {
    canvas.setFindOpen(true); const input = host.querySelector<HTMLInputElement>('[data-workflow-find] input')!; input.value = 'Hidden'; input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    await vi.waitFor(() => expect(host.querySelector('[data-node-id="a"]')).not.toBeNull()); await Promise.resolve();
    expect(canvas.getSelectedNodes()).toEqual([]); expect(host.querySelector<HTMLElement>('[data-workflow-find]')!.hidden).toBe(false); expect(document.activeElement).toBe(input);
  } finally { canvas.destroy(); host.remove(); }
});

it.each(['open', 'closed'] as const)('restores find focus after a rejected controlled reveal inside a %s shadow root', async mode => {
  const shadowHost = document.createElement('div'); document.body.append(shadowHost); const shadow = shadowHost.attachShadow({ mode }); const host = document.createElement('div'); shadow.append(host);
  let canvas!: ReturnType<typeof createWorkflowCanvas>; const onChange = vi.fn(() => false);
  canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'Hidden', position: { x: 0, y: 0 }, hidden: true }], edges: [] }, {
    controlled: { nodes: true }, onChange,
    findReveal: async node => { const graph = canvas.getSnapshot(); canvas.setGraph({ ...graph, nodes: graph.nodes.map(item => item.id === node.id ? { ...item, hidden: false } : item) }); return 'committed' as const; },
  });
  try {
    canvas.setFindOpen(true); const input = host.querySelector<HTMLInputElement>('[data-workflow-find] input')!;
    input.value = 'Hidden'; input.dispatchEvent(new Event('input', { bubbles: true })); input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    await vi.waitFor(() => expect(onChange).toHaveBeenCalled());
    await vi.waitFor(() => expect(shadow.activeElement).toBe(input));
    expect(canvas.getSelectedNodes()).toEqual([]); expect(host.querySelector<HTMLElement>('[data-workflow-find]')!.hidden).toBe(false);
  } finally { canvas.destroy(); shadowHost.remove(); }
});

it.each(['committed', 'proposed'] as const)('handles a nonselectable async find reveal with outcome %s', async outcome => {
  const host = document.createElement('div'); document.body.append(host); let complete!: (value: 'committed' | 'proposed') => void;
  const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'Hidden', position: { x: 100, y: 0 }, hidden: true, selectable: false }], edges: [] }, {
    findReveal: () => new Promise(resolve => { complete = resolve; }),
  });
  try {
    canvas.setFindOpen(true); const input = host.querySelector<HTMLInputElement>('[data-workflow-find] input')!;
    input.value = 'Hidden'; input.dispatchEvent(new Event('input', { bubbles: true })); input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    if (outcome === 'committed') { const graph = canvas.getSnapshot(); canvas.setGraph({ ...graph, nodes: graph.nodes.map(node => ({ ...node, hidden: false })) }); }
    complete(outcome);
    if (outcome === 'committed') await vi.waitFor(() => expect(host.querySelector<HTMLElement>('[data-workflow-find]')!.hidden).toBe(true));
    else { await Promise.resolve(); await Promise.resolve(); expect(host.querySelector<HTMLElement>('[data-workflow-find]')!.hidden).toBe(false); }
    expect(canvas.getSelectedNodes()).toEqual([]);
    if (outcome === 'committed') expect(document.activeElement).toBe(host.querySelector('[data-node-id=a]'));
    else expect(document.activeElement).toBe(input);
  } finally { canvas.destroy(); host.remove(); }
});
