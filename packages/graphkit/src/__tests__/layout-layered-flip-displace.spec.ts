import { describe, expect, it } from 'vitest';
import type { WorkflowCanvasNode } from '../canvas.js';
import { createWorkflowLayeredLayout, createWorkflowTreeLayout } from '../layout-layered.js';

// Source: workflow-canvas core/layout/layout.test.ts (flip, nested flip) and displace.test.ts.
const node = (id: string, extra: Partial<WorkflowCanvasNode> = {}): WorkflowCanvasNode => ({ id, label: id, position: { x: 0, y: 0 }, width: 40, height: 30, ...extra });
const ctx = (direction: 'down' | 'right' = 'down') => ({ direction, signal: new AbortController().signal });
type Box = { x: number; y: number; w: number; h: number };
const overlap = (a: Box, b: Box) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const anchorAt = (id: string, x = 0, y = 0) => ({ headerAnchors: new Map([[id, { x, y }]]), headerOffset: () => ({ x: 0, y: 0 }) });

describe.each([['tree', createWorkflowTreeLayout], ['layered', createWorkflowLayeredLayout]] as const)('%s flip displacement', (_name, create) => {
  it('keeps an anchored frame fixed and moves only the held box it covers, by the smallest push', async () => {
    const nodes = [node('g', { group: { expanded: true } }), node('a', { parentId: 'g' }), node('b', { parentId: 'g' }), node('c', { parentId: 'g' }),
      node('covered', { position: { x: 60, y: 40 } }), node('far', { position: { x: 0, y: 2000 } })];
    const result = new Map((await create({ pinned: new Set(['covered', 'far']), ...anchorAt('g') })({ nodes, edges: [] }, ctx())).map(entry => [entry.id, entry]));
    const g = result.get('g')!; expect(g.position).toEqual({ x: 0, y: 0 });
    const frame = { x: 0, y: 0, w: g.width!, h: g.height! };
    expect(result.get('far')!.position).toEqual({ x: 0, y: 2000 });
    const covered = result.get('covered')!.position;
    expect(overlap({ x: covered.x, y: covered.y, w: 40, h: 30 }, frame)).toBe(false);
    // Down clears by the node gap (frame bottom + 56); up/left/right are farther for this box.
    const down = frame.h + 56 - 40; const up = 40 - (-56 - 30); const right = frame.w + 56 - 60; const left = 60 + 56 + 40;
    expect(Math.min(down, up, right, left)).toBe(down);
    expect(covered).toEqual({ x: 60, y: frame.h + 56 });
  });

  it('treats ancestors of a nested flipped group as anchors, so their growth displaces their siblings', async () => {
    const nodes = [node('root', { group: { expanded: true } }), node('inner', { parentId: 'root', position: { x: 16, y: 16 }, group: { expanded: true } }),
      node('x', { parentId: 'inner' }), node('y', { parentId: 'inner' }), node('z', { parentId: 'inner' }), node('sib', { position: { x: 30, y: 70 } })];
    const laid = await create({ pinned: new Set(['root', 'sib']), ...anchorAt('inner', 16, 16) })({ nodes, edges: [] }, ctx());
    const result = new Map(laid.map(entry => [entry.id, entry]));
    const root = result.get('root')!; expect(root.position).toEqual({ x: 0, y: 0 });
    expect(result.get('inner')!.position).toEqual({ x: 16, y: 16 });
    const sib = result.get('sib')!.position;
    expect(overlap({ x: sib.x, y: sib.y, w: 40, h: 30 }, { x: 0, y: 0, w: root.width!, h: root.height! })).toBe(false);
    expect(sib).toEqual({ x: 30, y: root.height! + 56 });
  });

  it('tolerates overlaps between unchanged held boxes and pushes a covered box past every settled box', async () => {
    const nodes = [node('g', { group: { expanded: true } }), node('a', { parentId: 'g' }), node('b', { parentId: 'g' }), node('c', { parentId: 'g' }),
      node('h1', { position: { x: 500, y: 500 } }), node('h2', { position: { x: 510, y: 505 } }),
      node('covered', { position: { x: 100, y: 30 } }), node('blocker', { position: { x: 100, y: 130 } })];
    const result = new Map((await create({ pinned: new Set(['h1', 'h2', 'covered', 'blocker']), ...anchorAt('g') })({ nodes, edges: [] }, ctx())).map(entry => [entry.id, entry]));
    expect(result.get('h1')!.position).toEqual({ x: 500, y: 500 }); expect(result.get('h2')!.position).toEqual({ x: 510, y: 505 });
    expect(result.get('blocker')!.position).toEqual({ x: 100, y: 130 });
    const g = result.get('g')!; const frame = { x: 0, y: 0, w: g.width!, h: g.height! };
    const covered = result.get('covered')!.position; const box = { x: covered.x, y: covered.y, w: 40, h: 30 };
    expect(overlap(box, frame)).toBe(false); expect(overlap(box, { x: 100, y: 130, w: 40, h: 30 })).toBe(false);
  });

  it('leaves pinned boxes untouched when no group is anchored', async () => {
    const nodes = [node('g', { group: { expanded: true } }), node('a', { parentId: 'g' }), node('b', { parentId: 'g' }), node('held', { position: { x: 20, y: 20 } })];
    const result = new Map((await create({ pinned: new Set(['g', 'held']) })({ nodes, edges: [] }, ctx())).map(entry => [entry.id, entry.position]));
    expect(result.get('held')).toEqual({ x: 20, y: 20 });
  });

  it('pushes a held box covered by an unchanged anchored ancestor or a collapsed anchor (source displace.ts: every anchor is new)', async () => {
    const nodes = [node('root', { width: 600, height: 300, group: { expanded: true } }), node('inner', { parentId: 'root', position: { x: 16, y: 16 }, group: { expanded: true } }),
      node('x', { parentId: 'inner' }), node('o', { position: { x: 580, y: 100 } })];
    const result = new Map((await create({ pinned: new Set(['root', 'o']), ...anchorAt('inner', 16, 16) })({ nodes, edges: [] }, ctx())).map(entry => [entry.id, entry]));
    expect(result.get('root')!.width ?? 600).toBe(600); expect(result.get('o')!.position).toEqual({ x: 600 + 56, y: 100 });
    const collapsed = [node('g', { width: 300, height: 200, position: { x: 0, y: 0 }, group: { expanded: false } }), node('c', { parentId: 'g' }), node('p', { position: { x: 20, y: 20 } })];
    const closed = new Map((await create({ pinned: new Set(['p']), ...anchorAt('g', 5, 5) })({ nodes: collapsed, edges: [] }, ctx())).map(entry => [entry.id, entry.position]));
    expect(closed.get('g')).toEqual({ x: 5, y: 5 }); expect(closed.get('p')).toEqual({ x: 20, y: 5 - 56 - 30 });
  });

  it('respects node origins for displaced boxes', async () => {
    const nodes = [node('g', { group: { expanded: true } }), node('a', { parentId: 'g' }), node('b', { parentId: 'g' }), node('c', { parentId: 'g' }), node('o', { origin: [0.5, 0.5], position: { x: 80, y: 55 } })];
    const result = new Map((await create({ pinned: new Set(['o']), ...anchorAt('g') })({ nodes, edges: [] }, ctx())).map(entry => [entry.id, entry]));
    const g = result.get('g')!;
    expect(result.get('o')!.position).toEqual({ x: 80, y: g.height! + 56 + 15 });
  });
});

it('moves a covered box only across the flow of a staged container', async () => {
  const nodes = [node('g', { group: { expanded: true } }), node('a', { parentId: 'g' }), node('b', { parentId: 'g' }), node('c', { parentId: 'g' }), node('s', { position: { x: 200, y: 40 } })];
  const result = new Map((await createWorkflowLayeredLayout({ pinned: new Set(['s']), ...anchorAt('g'), stage: item => item.parentId ? undefined : 0 })({ nodes, edges: [] }, ctx())).map(entry => [entry.id, entry]));
  const g = result.get('g')!;
  expect(result.get('s')!.position).toEqual({ x: g.width! + 56, y: 40 });
});

it('grows a pinned ancestor frame left/up and shifts it back when an anchored child escapes it, without frameGrowth', async () => {
  // Source layout.ts: children reaching left of/above the padding shift by the overflow; a fixed frame shifts back by as much.
  const nodes = [node('root', { position: { x: 0, y: 0 }, width: 200, height: 120, group: { expanded: true } }), node('inner', { parentId: 'root', group: { expanded: true } }),
    node('x', { parentId: 'inner' }), node('y', { parentId: 'inner' })];
  const result = new Map((await createWorkflowLayeredLayout({ pinned: new Set(['root']), ...anchorAt('inner', -100, 20) })({ nodes, edges: [] }, ctx())).map(entry => [entry.id, entry]));
  const root = result.get('root')!; const inner = result.get('inner')!.position;
  expect(inner.x).toBe(16); expect(root.position.x).toBe(-116);
  expect(root.position.x + inner.x).toBe(-100);
});
