// @vitest-environment jsdom
import { expect, it, vi } from 'vitest';
import { mergeWorkflowInitialPositions, planWorkflowGroupFlipLayout } from '../group-flip-layout.js';
import { createWorkflowCanvas, type WorkflowCanvasNode, type WorkflowCanvasEdge } from '../canvas.js';
import { createWorkflowLayeredLayout } from '../layout-layered.js';
import { createWorkflowGridLayout } from '../layout-grid.js';
import { createWorkflowLayoutController } from '../layout-controller.js';
import { createGraphState } from '../graph-state.js';

it('plans nested anchors and retains only placed, visible nodes outside their subtrees', () => {
  const nodes: WorkflowCanvasNode[] = [
    { id: 'root', label: 'Root', position: { x: 50, y: 20 }, group: { expanded: true } },
    { id: 'inner', label: 'Inner', parentId: 'root', position: { x: 10, y: 10 }, group: { expanded: true } },
    { id: 'desc', label: 'Desc', parentId: 'inner', position: { x: 5, y: 5 } },
    { id: 'outside', label: 'Outside', position: { x: 900, y: 10 } },
    { id: 'hidden', label: 'Hidden', position: { x: 800, y: 10 }, hidden: true },
    { id: 'new', label: 'New', position: { x: 100, y: 10 } },
  ];
  const placed = [{ id: 'root', position: { x: 10, y: 20 }, headerOffset: { x: 4, y: 5 } }, { id: 'inner', position: { x: 10, y: 10 }, headerOffset: { x: 3, y: 2 } }, { id: 'desc', position: { x: 5, y: 5 } }, { id: 'outside', position: { x: 100, y: 10 } }, { id: 'hidden', position: { x: 50, y: 50 } }];
  const plan = planWorkflowGroupFlipLayout({ graph: { nodes, edges: [] }, placed, flippedIds: ['root', 'inner', 'new'], visibleIds: new Set(['root', 'inner', 'desc', 'outside', 'new']) });
  expect([...plan.headerAnchors]).toEqual([['root', { x: 14, y: 25 }], ['inner', { x: 13, y: 12 }]]); expect([...plan.pinned]).toEqual(['outside']);
  expect(plan.graph.nodes.find(node => node.id === 'outside')?.position).toEqual({ x: 100, y: 10 }); expect(nodes.find(node => node.id === 'outside')?.position.x).toBe(900);
  expect(() => planWorkflowGroupFlipLayout({ graph: { nodes, edges: [] }, placed: [{ id: 'root', position: { x: 0, y: 0 } }], flippedIds: ['root'], visibleIds: new Set(['root']) })).toThrow(/header offset/i);
});

it('captures explicit frame headers for source-style growth and invalidates the lease on host changes', async () => {
  const nodes: WorkflowCanvasNode[] = [{ id: 'g', label: 'Group', position: { x: 50, y: 50 }, width: 100, height: 30, group: { expanded: false } }, { id: 'a', label: 'A', parentId: 'g', position: { x: -20, y: -20 }, width: 40, height: 40 }];
  const host = document.createElement('div'); document.body.append(host); const canvas = createWorkflowCanvas(host, { nodes, edges: [] }, { jumps: false });
  const next = { nodes: nodes.map(node => node.id === 'g' ? { ...node, group: { expanded: true } } : node), edges: [] }; let current = true;
  const lease = canvas.prepareGroupFlipLayout(next, ['g'], { measureHeader: () => ({ x: 0, y: 0 }), captureFrameHeaders: true, measureFrameHeader: () => ({ width: 100, height: 30 }), isCurrent: () => current });
  try {
    expect(lease.frameHeaders?.get('g')).toEqual({ width: 100, height: 30 });
    const adapter = createWorkflowLayeredLayout({ pinned: lease.plan.pinned, headerAnchors: lease.plan.headerAnchors, headerOffset: lease.headerOffset, frameGrowth: { headers: lease.frameHeaders! } });
    const out = await adapter(lease.plan.graph, { direction: 'down', signal: new AbortController().signal }); expect(out.find(node => node.id === 'g')?.width).toBeGreaterThanOrEqual(132); expect(lease.isCurrent()).toBe(true);
    current = false; expect(lease.isCurrent()).toBe(false); expect(() => lease.headerOffset(next.nodes[0]!, { width: 132, height: 114 })).toThrow(/stale/i);
  } finally { lease.dispose(); canvas.destroy(); host.remove(); }
});

it.each(['reject', 'defer'] as const)('does not commit source-style frame growth when the host returns %s', async decision => {
  const graph = { nodes: [{ id: 'g', label: 'Group', position: { x: 100, y: 100 }, width: 100, height: 30, group: { expanded: true } }, { id: 'a', label: 'A', parentId: 'g', position: { x: -20, y: -20 }, width: 40, height: 40 }], edges: [] };
  const state = createGraphState<WorkflowCanvasNode, WorkflowCanvasEdge>(graph); const adapter = createWorkflowLayeredLayout({ pinned: new Set(['g', 'a']), frameGrowth: { headers: new Map([['g', { width: 100, height: 30 }]]) } });
  const controller = createWorkflowLayoutController({ state, adapters: { frame: adapter }, request: () => decision });
  try { expect(await controller.run('frame')).toBe(decision === 'reject' ? 'cancelled' : 'proposed'); expect(state.getSnapshot()).toEqual(graph); }
  finally { controller.dispose(); state.destroy(); }
});

it('cancels source-style frame growth before processing an aborted request', async () => {
  const signal = new AbortController(); signal.abort(); const adapter = createWorkflowLayeredLayout({ frameGrowth: { headers: new Map() } });
  await expect(adapter({ nodes: [], edges: [] }, { direction: 'down', signal: signal.signal })).rejects.toMatchObject({ name: 'AbortError' });
});

it.each([['layered', createWorkflowLayeredLayout], ['grid', createWorkflowGridLayout]] as const)('feeds retained positions and a resized group header anchor through %s layout and canvas', async (_name, createLayout) => {
  const nodes: WorkflowCanvasNode[] = [
    { id: 'group', label: 'Group', position: { x: 50, y: 50 }, width: 160, height: 80, group: { expanded: false } },
    { id: 'child', label: 'Child', parentId: 'group', position: { x: 10, y: 10 }, width: 240, height: 70 },
    { id: 'outside', label: 'Outside', position: { x: 600, y: 100 }, width: 100, height: 50 },
  ];
  const host = document.createElement('div'); document.body.append(host); const canvas = createWorkflowCanvas(host, { nodes, edges: [] }, { jumps: false });
  const requestId = canvas.requestGroupToggle('group')!;
  const next = { nodes: nodes.map(node => node.id === 'group' ? { ...node, group: { expanded: true } } : node.id === 'outside' ? { ...node, position: { x: 900, y: 100 } } : node), edges: [] };
  const plan = planWorkflowGroupFlipLayout({ graph: next, placed: [{ id: 'group', position: { x: 50, y: 50 }, headerOffset: { x: 0, y: 0 } }, { id: 'outside', position: { x: 600, y: 100 } }], flippedIds: ['group'], visibleIds: new Set(nodes.map(node => node.id)) });
  const state = createGraphState<WorkflowCanvasNode, WorkflowCanvasEdge>(plan.graph); const requested = vi.fn(() => 'accept' as const);
  const adapter = createLayout({ pinned: plan.pinned, headerAnchors: plan.headerAnchors, headerOffset: (_node, size) => ({ x: (size.width - 160) / 2, y: 0 }) });
  const controller = createWorkflowLayoutController({ state, adapters: { layered: adapter }, request: requested });
  try {
    expect(await controller.run('layered')).toBe('committed'); const laid = state.getSnapshot(); const group = laid.nodes.find(node => node.id === 'group')!;
    expect(group.width).toBeGreaterThan(160); expect(group.position.x + (group.width! - 160) / 2).toBe(50); expect(laid.nodes.find(node => node.id === 'outside')?.position).toEqual({ x: 600, y: 100 });
    expect(canvas.applyGroupLayout(requestId, laid)).toBe(true); expect(canvas.getSnapshot().nodes.find(node => node.id === 'group')?.group?.expanded).toBe(true); expect(requested).toHaveBeenCalledOnce();
  } finally { controller.dispose(); state.destroy(); canvas.destroy(); host.remove(); }
});

it('merges initial child positions without replacing retained nodes or flip header anchors', () => {
  const graph = { nodes: [
    { id: 'group', label: 'Group', position: { x: 0, y: 0 }, group: { expanded: true } },
    { id: 'held', label: 'Held', parentId: 'group', position: { x: 0, y: 0 } },
    { id: 'nested', label: 'Nested', parentId: 'group', position: { x: 0, y: 0 }, group: { expanded: true } },
    { id: 'outside', label: 'Outside', position: { x: 10, y: 10 } },
  ], edges: [] };
  const plan = planWorkflowGroupFlipLayout({ graph, placed: [{ id: 'group', position: { x: 10, y: 20 }, headerOffset: { x: 1, y: 2 } }, { id: 'outside', position: { x: 40, y: 50 } }], flippedIds: ['group'], visibleIds: new Set(graph.nodes.map(node => node.id)) });
  const initial = new Map([['group', { x: 1, y: 2 }], ['held', { x: 20, y: 80 }], ['nested', { x: 30, y: 40 }], ['outside', { x: 0, y: 0 }], ['unknown', { x: 1, y: 1 }]]);
  const merged = mergeWorkflowInitialPositions(plan, initial);
  expect(merged.headerAnchors.get('group')).toEqual({ x: 11, y: 22 });
  expect(merged.headerAnchors.get('nested')).toEqual({ x: 30, y: 40 });
  expect(merged.pinned.has('held')).toBe(true); expect(merged.pinned.has('outside')).toBe(true);
  expect(merged.graph.nodes.find(node => node.id === 'held')!.position).toEqual({ x: 20, y: 80 });
  expect(merged.graph.nodes.find(node => node.id === 'outside')!.position).toEqual({ x: 40, y: 50 });
  initial.get('held')!.x = 999; expect(merged.graph.nodes.find(node => node.id === 'held')!.position.x).toBe(20);
  expect(plan.pinned.has('held')).toBe(false); expect(graph.nodes[1]!.position).toEqual({ x: 0, y: 0 });
});
