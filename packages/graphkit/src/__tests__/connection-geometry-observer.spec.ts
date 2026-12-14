import { expect, it, vi } from 'vitest';
import { createWorkflowConnectionSession } from '../connection-session.js';
import { observeWorkflowConnection } from '../connection-observer.js';
import { observeWorkflowConnectionGeometry } from '../connection-geometry-observer.js';
import type { WorkflowInternalNode } from '../graph-inspection.js';
const start = { nodeId: 'a', id: 'out', kind: 'source' as const };
const target = { nodeId: 'b', id: 'in', kind: 'target' as const };
function internal(id: string, x: number): WorkflowInternalNode<{ id: string }> {
  return {
    userNode: { id },
    measured: { width: 100, height: 50 },
    internals: {
      positionAbsolute: { x, y: 0 },
      handleBounds: {
        source:
          id === 'a'
            ? [
                {
                  nodeId: 'a',
                  id: 'out',
                  type: 'source',
                  side: 'right',
                  x: x + 90,
                  y: 20,
                  width: 10,
                  height: 10,
                },
              ]
            : [],
        target:
          id === 'b'
            ? [
                {
                  nodeId: 'b',
                  id: 'in',
                  type: 'target',
                  side: 'left',
                  x,
                  y: 20,
                  width: 10,
                  height: 10,
                },
              ]
            : [],
      },
    },
  };
}
it('observes endpoints, valid target snap, pane pointer and changing geometry', () => {
  const session = createWorkflowConnectionSession({
    dragThreshold: 0,
    onCommit: () => 'committed',
  });
  const base = observeWorkflowConnection(session, {
    screenToFlow: (p) => ({ x: p.x / 2, y: p.y / 2 }),
  });
  let b = 200;
  let notify = () => {};
  const dispose = vi.fn();
  const observer = observeWorkflowConnectionGeometry(base, {
    getInternalNode: (id) => internal(id, id === 'a' ? 0 : b),
    screenToPane: (p) => ({ x: p.x - 10, y: p.y - 20 }),
    flowToPane: (p) => ({ x: p.x * 2 + 3, y: p.y * 2 + 5 }),
    subscribeGeometry: (listener) => {
      notify = listener;
      return dispose;
    },
  });
  expect(observer.get()).toMatchObject({
    inProgress: false,
    from: null,
    to: null,
  });
  session.beginPointer(start, { x: 20, y: 30 });
  expect(observer.get()).toMatchObject({
    inProgress: true,
    from: { x: 95, y: 25 },
    fromPosition: 'right',
    to: { x: 10, y: 10 },
    toFlow: { x: 10, y: 15 },
    toPosition: 'left',
    pointer: { x: 10, y: 10 },
  });
  session.movePointer({ x: 400, y: 60 }, target);
  expect(observer.get()).toMatchObject({
    isValid: true,
    to: { x: 413, y: 55 },
    toFlow: { x: 205, y: 25 },
    toPosition: 'left',
    toNode: { userNode: { id: 'b' } },
  });
  b = 240;
  notify();
  expect(observer.get().to).toEqual({ x: 493, y: 55 });
  expect(observer.get().toFlow).toEqual({ x: 245, y: 25 });
  session.endPointer({ x: 400, y: 60 }, target);
  expect(observer.get()).toMatchObject({ inProgress: false, to: null });
  observer.destroy();
  expect(dispose).toHaveBeenCalledTimes(1);
  base.destroy();
  session.dispose();
});
it('leaves unresolved geometry explicit and preserves invalid/controlled outcomes', () => {
  let valid = false;
  const session = createWorkflowConnectionSession({
    dragThreshold: 0,
    validate: () => valid,
    onCommit: () => 'proposed',
  });
  const base = observeWorkflowConnection(session, { screenToFlow: (p) => p });
  const observer = observeWorkflowConnectionGeometry(base, {
    getInternalNode: (id) => (id === 'a' ? internal(id, 0) : undefined),
    screenToPane: (p) => p,
    flowToPane: (p) => p,
  });
  const changes: unknown[] = [];
  observer.subscribe((state, event) => changes.push({ state, event }));
  session.beginPointer(start, { x: 0, y: 0 });
  session.movePointer({ x: 300, y: 30 }, target);
  expect(observer.get()).toMatchObject({
    isValid: false,
    to: { x: 300, y: 30 },
    toHandle: null,
    toNode: null,
    toPosition: 'left',
  });
  session.endPointer({ x: 300, y: 30 }, target);
  expect(changes.at(-1)).toMatchObject({
    state: { inProgress: false },
    event: { outcome: 'invalid' },
  });
  valid = true;
  session.beginPointer(start, { x: 0, y: 0 });
  session.movePointer({ x: 300, y: 30 }, target);
  expect(observer.get()).toMatchObject({
    isValid: true,
    to: { x: 300, y: 30 },
    toHandle: null,
  });
  session.endPointer({ x: 300, y: 30 }, target);
  expect(changes.at(-1)).toMatchObject({ event: { outcome: 'proposed' } });
  observer.destroy();
  base.destroy();
  session.dispose();
});
it('stays coherent with reentrant geometry changes and no stale listeners', () => {
  const session = createWorkflowConnectionSession({
    dragThreshold: 0,
    onCommit: () => 'committed',
  });
  const base = observeWorkflowConnection(session, { screenToFlow: (p) => p });
  let x = 0;
  let notify = () => {};
  const observer = observeWorkflowConnectionGeometry(base, {
    getInternalNode: (id) => internal(id, x),
    screenToPane: (p) => p,
    flowToPane: (p) => p,
    subscribeGeometry: (listener) => {
      notify = listener;
      return () => {};
    },
  });
  const later = vi.fn();
  observer.subscribe((state) => {
    if (state.inProgress && x === 0) {
      x = 20;
      notify();
    }
  });
  observer.subscribe(later);
  session.beginPointer(start, { x: 0, y: 0 });
  expect(observer.get().from).toEqual({ x: 115, y: 25 });
  expect(later).toHaveBeenCalledTimes(1);
  expect(later.mock.calls[0][0].from).toEqual({ x: 115, y: 25 });
  observer.destroy();
  base.destroy();
  session.dispose();
});
