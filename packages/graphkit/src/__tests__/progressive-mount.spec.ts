// @vitest-environment jsdom
import { expect, it, vi } from 'vitest';
import { createWorkflowProgressiveClock, createWorkflowProgressiveMount, type WorkflowProgressiveClock } from '../progressive-mount.js';

function fakeClock() {
  let now = 0; const queue: Array<() => void> = [];
  const clock: WorkflowProgressiveClock = { now: () => now++, schedule(callback) { let live = true; queue.push(() => { if (live) callback(); }); return () => { live = false; }; } };
  return { clock, frame() { queue.shift()?.(); }, all() { while (queue.length) queue.shift()!(); } };
}

it('mounts priority ancestors before children and edges only after endpoints, retaining source indexes', async () => {
  const f = fakeClock(); const nodes: string[] = []; const edges: [string, number][] = []; const installed = new Set<string>();
  const scheduler = createWorkflowProgressiveMount({ clock: f.clock, budgetMs: 1, hasNode: id => installed.has(id), hasEdge: () => false,
    mountNode(node: {id:string;parentId?:string}) { nodes.push(node.id); installed.add(node.id); }, mountEdge(edge: {id:string;source:string;target:string}, index) { edges.push([edge.id, index]); }, onError(error) { throw error; } });
  scheduler.replace({ nodes: [{ id: 'first' }, { id: 'child', parentId: 'group' }, { id: 'group' }], edges: [{ id: 'link', source: 'first', target: 'child' }, { id: 'loop', source: 'child', target: 'child' }] }, ['child']);
  f.frame(); expect(nodes).toEqual(['group']); f.frame(); expect(nodes).toEqual(['group', 'child']); f.all();
  expect(nodes).toEqual(['group', 'child', 'first']); expect(edges).toEqual([['loop', 1], ['link', 0]]); expect(await scheduler.whenComplete()).toBe('complete'); scheduler.destroy();
});

it('materializes focus targets immediately and cancels stale jobs on graph replacement', async () => {
  const f = fakeClock(); const installed = new Set<string>(); const mounted: string[] = [];
  const scheduler = createWorkflowProgressiveMount({ clock: f.clock, budgetMs: 1, hasNode: id => installed.has(id), hasEdge: () => false,
    mountNode(node: {id:string;parentId?:string}) { mounted.push(node.id); installed.add(node.id); }, mountEdge(_edge: {id:string;source:string;target:string}) {}, onError(error) { throw error; } });
  scheduler.replace({ nodes: [{ id: 'a' }, { id: 'b', parentId: 'a' }], edges: [] }); const old = scheduler.whenComplete();
  expect(scheduler.materializeNode('b')).toBe(true); expect(mounted).toEqual(['a', 'b']);
  scheduler.replace({ nodes: [{ id: 'c' }], edges: [] }); expect(await old).toBe('cancelled'); f.all(); expect(mounted).toEqual(['a', 'b', 'c']); expect(await scheduler.whenComplete()).toBe('complete'); scheduler.destroy();
});

it('reports missing parents, cycles and dangling edges without starving valid nodes', async () => {
  const f = fakeClock(); const diagnostics: string[] = []; const mounted: string[] = [];
  const scheduler = createWorkflowProgressiveMount({ clock: f.clock, hasNode: () => false, hasEdge: () => false,
    mountNode(node: {id:string;parentId?:string}) { mounted.push(node.id); }, mountEdge(_edge: {id:string;source:string;target:string}) {}, onDiagnostic(diagnostic) { diagnostics.push(diagnostic.type); }, onError(error) { throw error; } });
  scheduler.replace({ nodes: [{ id: 'a', parentId: 'b' }, { id: 'b', parentId: 'a' }, { id: 'c', parentId: 'missing' }], edges: [{ id: 'e', source: 'c', target: 'missing' }] }); f.all();
  expect(new Set(mounted)).toEqual(new Set(['a', 'b', 'c'])); expect(diagnostics).toEqual(expect.arrayContaining(['parent-cycle', 'missing-parent', 'missing-endpoint'])); expect(scheduler.getDiagnostics()).toHaveLength(3); expect(await scheduler.whenComplete()).toBe('incomplete'); scheduler.destroy();
});

it('reports a host mount failure and cancels pending work on destroy', async () => {
  const f = fakeClock(); const error = new Error('mount failed'); const onError = vi.fn(); const scheduler = createWorkflowProgressiveMount({ clock: f.clock, hasNode: () => false, hasEdge: () => false,
    mountNode(_node: {id:string}) { throw error; }, mountEdge(_edge: {id:string;source:string;target:string}) {}, onError });
  scheduler.replace({ nodes: [{ id: 'a' }], edges: [] }); f.all(); expect(onError).toHaveBeenCalledWith(error); expect(await scheduler.whenComplete()).toBe('failed');
  scheduler.replace({ nodes: [{ id: 'b' }], edges: [] }); const pending = scheduler.whenComplete(); scheduler.destroy(); expect(await pending).toBe('cancelled'); f.all(); expect(onError).toHaveBeenCalledOnce();
});

it('switches a pending frame to a timer when the document becomes hidden', () => {
  vi.useFakeTimers();
  // Use a document with a window so the clock can own both schedules.
  const frame = document.createElement('iframe'); document.body.append(frame); const child = frame.contentDocument!; Object.defineProperty(child, 'hidden', { value: false, writable: true, configurable: true });
  const request = vi.spyOn(frame.contentWindow!, 'requestAnimationFrame').mockImplementation(() => 1); const cancel = vi.spyOn(frame.contentWindow!, 'cancelAnimationFrame').mockImplementation(() => {}); const callback = vi.fn();
  try { const stop = createWorkflowProgressiveClock(child).schedule(callback); Object.defineProperty(child, 'hidden', { value: true, configurable: true }); child.dispatchEvent(new Event('visibilitychange')); expect(cancel).toHaveBeenCalledWith(1); vi.runAllTimers(); expect(callback).toHaveBeenCalledOnce(); stop(); expect(request).toHaveBeenCalledOnce(); }
  finally { request.mockRestore(); cancel.mockRestore(); frame.remove(); vi.useRealTimers(); }
});


it('cancels an individual completion waiter without cancelling the graph job', async () => {
  const f = fakeClock(); const mounted: string[] = []; const scheduler = createWorkflowProgressiveMount({ clock: f.clock, hasNode: () => false, hasEdge: () => false, mountNode(node: {id:string}) { mounted.push(node.id); }, mountEdge(_edge: {id:string;source:string;target:string}) {}, onError(error) { throw error; } });
  scheduler.replace({ nodes: [{ id: 'a' }], edges: [] }); const controller = new AbortController(); const waiting = scheduler.whenComplete(controller.signal); controller.abort(); expect(await waiting).toBe('cancelled'); f.all(); expect(mounted).toEqual(['a']); expect(await scheduler.whenComplete()).toBe('complete'); scheduler.destroy();
});

it('stops the old edge scan when hasEdge reentrantly replaces the graph and returns true', async () => {
  const f = fakeClock(); const seen: string[] = []; const mounted: string[] = []
  let scheduler!: ReturnType<typeof createWorkflowProgressiveMount<{ id: string }, { id: string; source: string; target: string }>>
  scheduler = createWorkflowProgressiveMount({ clock: f.clock, hasNode: () => false, hasEdge(id) { seen.push(id); if (id === 'old1') { scheduler.replace({ nodes: [{ id: 'new' }], edges: [] }); return true } return false }, mountNode(node) { mounted.push(node.id) }, mountEdge() {}, onError(error) { throw error } })
  scheduler.replace({ nodes: [{ id: 'a' }, { id: 'b' }], edges: [{ id: 'old1', source: 'a', target: 'b' }, { id: 'old2', source: 'a', target: 'b' }] })
  f.all(); expect(seen).toEqual(['old1']); expect(mounted).toEqual(['new']); expect(await scheduler.whenComplete()).toBe('complete'); scheduler.destroy()
})

it('stops the old edge scan when hasEdge reentrantly destroys the scheduler and returns true', async () => {
  const f = fakeClock(); const seen: string[] = []
  let scheduler!: ReturnType<typeof createWorkflowProgressiveMount<{ id: string }, { id: string; source: string; target: string }>>
  scheduler = createWorkflowProgressiveMount({ clock: f.clock, hasNode: () => false, hasEdge(id) { seen.push(id); scheduler.destroy(); return true }, mountNode() {}, mountEdge() {}, onError(error) { throw error } })
  scheduler.replace({ nodes: [{ id: 'a' }, { id: 'b' }], edges: [{ id: 'old1', source: 'a', target: 'b' }, { id: 'old2', source: 'a', target: 'b' }] })
  f.all(); expect(seen).toEqual(['old1']); expect(await scheduler.whenComplete()).toBe('cancelled')
})

it('does not recursively mount a pending ancestor or expose its child and edge before the ancestor completes', async () => {
  const f = fakeClock(); const order: string[] = []; let nested: boolean | undefined
  let scheduler!: ReturnType<typeof createWorkflowProgressiveMount<{ id: string; parentId?: string }, { id: string; source: string; target: string }>>
  scheduler = createWorkflowProgressiveMount({ clock: f.clock, hasNode: () => false, hasEdge: () => false, mountNode(node) { order.push(`start:${node.id}`); if (node.id === 'parent') { expect(scheduler.materializeNode('parent')).toBe(false); nested = scheduler.materializeNode('child') } order.push(`end:${node.id}`) }, mountEdge(edge) { order.push(`edge:${edge.id}`) }, onError(error) { throw error } })
  scheduler.replace({ nodes: [{ id: 'parent' }, { id: 'child', parentId: 'parent' }], edges: [{ id: 'edge', source: 'parent', target: 'child' }] }); f.all()
  expect(nested).toBe(false); expect(order).toEqual(['start:parent', 'end:parent', 'start:child', 'end:child', 'edge:edge']); expect(await scheduler.whenComplete()).toBe('complete'); scheduler.destroy()
})

it('does not let an old in-flight mount interfere with a replacement using the same ID', async () => {
  const f = fakeClock(); const mounted: string[] = []; let replaced = false
  let scheduler!: ReturnType<typeof createWorkflowProgressiveMount<{ id: string }, { id: string; source: string; target: string }>>
  scheduler = createWorkflowProgressiveMount({ clock: f.clock, hasNode: () => false, hasEdge: () => false, mountNode(node) { mounted.push(node.id); if (!replaced) { replaced = true; scheduler.replace({ nodes: [{ id: 'a' }], edges: [] }) } }, mountEdge() {}, onError(error) { throw error } })
  scheduler.replace({ nodes: [{ id: 'a' }], edges: [] }); f.all(); expect(mounted).toEqual(['a', 'a']); expect(await scheduler.whenComplete()).toBe('complete'); scheduler.destroy()
})
