// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { createWorkflowCanvas } from '../canvas.js';

function setup(controlled = false) {
  let decision: 'accept' | 'reject' | 'defer' = 'accept'; const calls: { x: number; y: number; zoom: number }[] = [];
  const host = document.createElement('div'); document.body.append(host);
  let canvas!: ReturnType<typeof createWorkflowCanvas>;
  canvas = createWorkflowCanvas(host, { nodes: [
    { id: 'a', label: 'A', position: { x: 0, y: 0 }, width: 100, height: 50 },
    { id: 'b', label: 'B', position: { x: 1000, y: 0 }, width: 100, height: 50 },
  ], edges: [{ id: 'main', source: 'a', target: 'b' }, { id: 'jump', source: 'a', target: 'b' }] }, { jumpThreshold: 100, navigation: { minZoom: 0.1, maxZoom: 4, controlled, request(viewport) { calls.push(viewport); if (controlled && decision === 'accept' && canvas) canvas.setViewport(viewport); return decision; } } });
  const root = host.querySelector<HTMLElement>('.graphkit-canvas')!;
  Object.defineProperties(root, { clientWidth: { configurable: true, value: 800 }, clientHeight: { configurable: true, value: 600 } });
  canvas.setViewport({ x: 0, y: 0, zoom: 1 });
  return { canvas, host, calls, decide: (value: typeof decision) => { decision = value; }, back: () => root.querySelector<HTMLButtonElement>('[aria-label="Back"]')!.click(), dispose() { canvas.destroy(); host.remove(); } };
}

describe('jump history and controlled viewport policy', () => {
  it.each(['reject', 'defer'] as const)('does not leave a Back entry for a %s focus request', decision => {
    const f = setup();
    try {
      f.decide(decision); f.canvas.focusNode('b'); expect(f.canvas.getViewport()).toEqual({ x: 0, y: 0, zoom: 1 });
      f.decide('accept'); f.canvas.panBy({ x: 50, y: 0 }); const afterPan = f.canvas.getViewport();
      expect(afterPan.x).toBe(50); f.back(); expect(f.canvas.getViewport()).toEqual(afterPan);
    } finally { f.dispose(); }
  });
  it.each(['reject', 'defer'] as const)('retains a Back entry when returning is %s', decision => {
    const f = setup();
    try {
      f.decide('accept'); f.canvas.focusNode('b'); const focused = f.canvas.getViewport(); expect(focused.x).not.toBe(0);
      f.decide(decision); f.back(); expect(f.canvas.getViewport()).toEqual(focused);
      f.decide('accept'); f.back(); expect(f.canvas.getViewport()).toEqual({ x: 0, y: 0, zoom: 1 });
    } finally { f.dispose(); }
  });
  it('keeps controlled history unchanged for a deferred request when the host later accepts a pan', () => {
    const f = setup(true);
    try { f.decide('defer'); f.canvas.focusNode('b'); f.decide('accept'); f.canvas.panBy({ x: 50, y: 0 }); const after = f.canvas.getViewport(); expect(after.x).toBe(50); f.back(); expect(f.canvas.getViewport()).toEqual(after); }
    finally { f.dispose(); }
  });
  it('records a deferred controlled jump only when its viewport is later synchronized', () => {
    const f = setup(true);
    try {
      f.decide('defer'); f.canvas.focusNode('b'); const proposal = f.calls.at(-1)!;
      expect(f.canvas.getViewport()).toEqual({ x: 0, y: 0, zoom: 1 });
      f.canvas.setViewport(proposal); expect(f.canvas.getViewport()).toEqual(proposal);
      f.decide('accept'); f.back(); expect(f.canvas.getViewport()).toEqual({ x: 0, y: 0, zoom: 1 });
    } finally { f.dispose(); }
  });
  it('does not revive a deferred jump after an intervening host viewport sync', () => {
    const f = setup(true);
    try {
      f.decide('defer'); f.canvas.focusNode('b'); const stale = f.calls.at(-1)!;
      f.canvas.setViewport({ x: 20, y: 0, zoom: 1 });
      f.canvas.setViewport(stale); const current = f.canvas.getViewport();
      f.decide('accept'); f.back(); expect(f.canvas.getViewport()).toEqual(current);
    } finally { f.dispose(); }
  });
  it('keeps a permitted zoom above two when navigating with a jump chip', () => {
    const f = setup();
    try {
      f.canvas.setViewport({ x: 0, y: 0, zoom: 3 });
      f.host.querySelector<HTMLButtonElement>('[data-jump="jump"]')!.click();
      expect(f.canvas.getViewport().zoom).toBe(3);
    } finally { f.dispose(); }
  });
});

it('uses explicit proposal identity to ignore wrong or stale host acknowledgments', () => {
  type TokenViewport = { x: number; y: number; zoom: number };
  let requested: { viewport: TokenViewport; id: string }[] = [];
  const host = document.createElement('div'); document.body.append(host);
  const options = { navigation: { controlled: true, request: (viewport: TokenViewport, context: { proposalId: string }) => { requested.push({ viewport, id: context.proposalId }); return 'defer' as const; } } } as unknown as Parameters<typeof createWorkflowCanvas>[2];
  const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 } }, { id: 'b', label: 'B', position: { x: 500, y: 0 } }], edges: [] }, options);
  const root = host.querySelector<HTMLElement>('.graphkit-canvas')!; Object.defineProperties(root, { clientWidth: { value: 800 }, clientHeight: { value: 600 } });
  const set = canvas.setViewport as unknown as (viewport: TokenViewport, options?: { proposalId?: string }) => void;
  try {
    canvas.setViewport({ x: 0, y: 0, zoom: 1 }); requested = []; canvas.focusNode('b');
    const first = requested.at(-1)!; expect(typeof first.id).toBe('string');
    set(first.viewport, { proposalId: 'wrong' });
    root.querySelector<HTMLButtonElement>('[aria-label="Back"]')!.click(); expect(canvas.getViewport()).toEqual(first.viewport);
    canvas.focusNode('a'); const second = requested.at(-1)!; expect(second.id).not.toBe(first.id);
    set(second.viewport, { proposalId: first.id });
    root.querySelector<HTMLButtonElement>('[aria-label="Back"]')!.click(); expect(canvas.getViewport()).toEqual(second.viewport);
  } finally { canvas.destroy(); host.remove(); }
});

it('commits history only for a matching explicit deferred proposal token', () => {
  let captured: { viewport: { x: number; y: number; zoom: number }; id: string } | undefined;
  let accept = false; let canvas!: ReturnType<typeof createWorkflowCanvas>;
  const host = document.createElement('div'); document.body.append(host);
  canvas = createWorkflowCanvas(host, { nodes: [{ id: 'b', label: 'B', position: { x: 500, y: 0 } }], edges: [] }, { navigation: { controlled: true, request(viewport, context) { captured = { viewport: { ...viewport }, id: context.proposalId }; if (accept) { canvas.setViewport(viewport, context); return 'accept'; } return 'defer'; } } });
  const root = host.querySelector<HTMLElement>('.graphkit-canvas')!; Object.defineProperties(root, { clientWidth: { value: 800 }, clientHeight: { value: 600 } });
  try {
    canvas.setViewport({ x: 0, y: 0, zoom: 1 }); canvas.focusNode('b'); const proposal = captured!;
    expect(canvas.getViewport()).toEqual({ x: 0, y: 0, zoom: 1 }); canvas.setViewport(proposal.viewport, { proposalId: proposal.id });
    expect(canvas.getViewport()).toEqual(proposal.viewport); accept = true; root.querySelector<HTMLButtonElement>('[aria-label="Back"]')!.click();
    expect(canvas.getViewport()).toEqual({ x: 0, y: 0, zoom: 1 });
  } finally { canvas.destroy(); host.remove(); }
});

it('does not commit history after a synchronous acknowledgment with the wrong identity', () => {
  let canvas!: ReturnType<typeof createWorkflowCanvas>; let requestWrong = false;
  const host = document.createElement('div'); document.body.append(host);
  canvas = createWorkflowCanvas(host, { nodes: [{ id: 'b', label: 'B', position: { x: 500, y: 0 } }], edges: [] }, { navigation: { controlled: true, request(viewport) { if (requestWrong) canvas.setViewport(viewport, { proposalId: 'wrong' }); return 'accept'; } } });
  const root = host.querySelector<HTMLElement>('.graphkit-canvas')!; Object.defineProperties(root, { clientWidth: { value: 800 }, clientHeight: { value: 600 } });
  try {
    canvas.setViewport({ x: 0, y: 0, zoom: 1 }); requestWrong = true; canvas.focusNode('b');
    requestWrong = false; canvas.setViewport({ x: 20, y: 0, zoom: 1 }); const after = canvas.getViewport();
    root.querySelector<HTMLButtonElement>('[aria-label="Back"]')!.click(); expect(canvas.getViewport()).toEqual(after);
  } finally { canvas.destroy(); host.remove(); }
});

it('zooms a focused find result to readable size and Back restores the original zoom', () => {
  const f = setup();
  try {
    f.canvas.setViewport({ x: 10, y: 20, zoom: 0.2 }); f.canvas.setFindOpen(true);
    const input = f.host.querySelector<HTMLInputElement>('[data-workflow-find] input')!;
    input.value = 'B'; input.dispatchEvent(new Event('input', { bubbles: true })); input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    expect(f.canvas.getSelectedNodes().map(node => node.id)).toEqual(['b']); expect(f.canvas.getViewport().zoom).toBe(1);
    f.back(); expect(f.canvas.getViewport()).toEqual({ x: 10, y: 20, zoom: 0.2 });
  } finally { f.dispose(); }
});

it('proposes readable focus zoom for controlled viewport without committing it', () => {
  const f = setup(true);
  try {
    f.canvas.setViewport({ x: 10, y: 20, zoom: 0.2 }); f.decide('defer'); f.canvas.focusNode('b');
    expect(f.calls.at(-1)?.zoom).toBe(1); expect(f.canvas.getViewport()).toEqual({ x: 10, y: 20, zoom: 0.2 });
  } finally { f.dispose(); }
});

it('respects a maximum zoom below one when focusing a node', () => {
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'b', label: 'B', position: { x: 500, y: 0 }, width: 100, height: 50 }], edges: [] }, { navigation: { minZoom: 0.1, maxZoom: 0.75 } });
  const root = host.querySelector<HTMLElement>('.graphkit-canvas')!; Object.defineProperties(root, { clientWidth: { value: 800 }, clientHeight: { value: 600 } });
  try { canvas.setViewport({ x: 0, y: 0, zoom: 0.2 }); canvas.focusNode('b'); expect(canvas.getViewport().zoom).toBe(0.75); }
  finally { canvas.destroy(); host.remove(); }
});

it('retains an already readable zoom while focusing a node', () => {
  const f = setup();
  try { f.canvas.setViewport({ x: 0, y: 0, zoom: 2.5 }); f.canvas.focusNode('b'); expect(f.canvas.getViewport().zoom).toBe(2.5); }
  finally { f.dispose(); }
});
