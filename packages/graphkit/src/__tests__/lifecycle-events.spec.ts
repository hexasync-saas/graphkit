import { expect, it } from 'vitest';
import { createWorkflowLifecycle } from '../lifecycle.js';
import { createWorkflowLifecycleEvents, type WorkflowLifecycleHookEvent } from '../lifecycle-events.js';

it('emits post-commit init once and nodes on each readiness transition with independent snapshots', () => {
  const lifecycle = createWorkflowLifecycle(); const tasks: (() => void)[] = []; const instance = {}; const nodes = [{ id: 'a', data: new Map([['x', 1]]) }, { id: 'hidden', data: new Map() }];
  const events = createWorkflowLifecycleEvents({ lifecycle, instance, getNodes: () => nodes, schedule: task => { tasks.push(task); } });
  const seen: WorkflowLifecycleHookEvent<typeof nodes[number], typeof instance>[] = [];
  events.subscribe(event => { if (event.type === 'nodesInitialized') event.nodes[0]!.data.set('x', 9); });
  events.subscribe(event => seen.push(event));
  lifecycle.mount(); lifecycle.setViewportSize(400, 300); lifecycle.setNodeMeasurements([{ id: 'a', width: 10, height: 10, handleBoundsResolved: true }, { id: 'hidden', hidden: true }]);
  expect(seen).toEqual([]); tasks.shift()!(); expect(seen.map(event => event.type)).toEqual(['init', 'nodesInitialized']);
  expect(seen[0]).toMatchObject({ instance }); const first = seen[1]!; if (first.type !== 'nodesInitialized') throw new Error('Missing nodes');
  expect(first.nodes.map(node => node.id)).toEqual(['a', 'hidden']); expect(first.nodes[0]!.data.get('x')).toBe(1); expect(nodes[0]!.data.get('x')).toBe(1);
  lifecycle.setNodeMeasurements([{ id: 'a' }]); tasks.shift()!(); lifecycle.setNodeMeasurements([{ id: 'a', width: 10, height: 10, handleBoundsResolved: true }]); tasks.shift()!();
  expect(seen.map(event => event.type)).toEqual(['init', 'nodesInitialized', 'nodesInitialized']); events.dispose(); lifecycle.dispose();
});
it('forwards explicit update requests and errors in order, without fabricating a measurement', () => {
  const lifecycle = createWorkflowLifecycle(); const events = createWorkflowLifecycleEvents({ lifecycle, instance: {}, getNodes: () => [] }); const seen: string[] = [];
  events.subscribe(event => { seen.push(event.type); if (event.type === 'updateNodeInternals') lifecycle.reportError({ code: 'X', message: 'failed', stage: 'test' }); });
  events.subscribe(event => { if (event.type === 'updateNodeInternals') { expect(event.ids).toEqual(['unknown', 'unknown']); seen.push('second update'); } else if (event.type === 'error') seen.push('second error'); });
  events.notifyNodeInternals(['unknown', 'unknown']); expect(seen).toEqual(['updateNodeInternals', 'second update', 'error', 'second error']);
  expect(lifecycle.getSnapshot().nodesMeasured).toBe(false); events.dispose(); lifecycle.dispose();
});
it('suppresses pending notifications on dispose and coalesces intermediate readiness', () => {
  const lifecycle = createWorkflowLifecycle(); const tasks: (() => void)[] = []; const events = createWorkflowLifecycleEvents({ lifecycle, instance: {}, getNodes: () => [], schedule: fn => tasks.push(fn) }); let calls = 0;
  events.subscribe(() => calls++); lifecycle.mount(); lifecycle.setNodeMeasurements([{ id: 'a', width: 10, height: 10, handleBoundsResolved: true }]); lifecycle.setNodeMeasurements([{ id: 'a' }]);
  tasks.shift()!(); expect(calls).toBe(0); lifecycle.setViewportSize(10, 10); lifecycle.dispose(); tasks.shift()!(); expect(calls).toBe(0);
  expect(() => events.notifyNodeInternals('a')).toThrow(/disposed/);
});
it('rechecks readiness after a reentrant init listener changes or disposes the lifecycle', () => {
  for (const dispose of [false, true]) {
    const lifecycle = createWorkflowLifecycle(); const tasks: (() => void)[] = [];
    const events = createWorkflowLifecycleEvents({ lifecycle, instance: {}, getNodes: () => [{ id: 'a' }], schedule: fn => tasks.push(fn) });
    const seen: string[] = []; events.subscribe(event => { seen.push(event.type); if (event.type === 'init') { if (dispose) lifecycle.dispose(); else lifecycle.setNodeMeasurements([{ id: 'a' }]); } });
    lifecycle.mount(); lifecycle.setViewportSize(10, 10); lifecycle.setNodeMeasurements([{ id: 'a', width: 10, height: 10, handleBoundsResolved: true }]);
    tasks.shift()!(); expect(seen).toEqual(['init']);
    if (!dispose) { lifecycle.setNodeMeasurements([{ id: 'a', width: 10, height: 10, handleBoundsResolved: true }]); tasks.shift()!(); expect(seen).toEqual(['init', 'nodesInitialized']); lifecycle.dispose(); }
  }
});
