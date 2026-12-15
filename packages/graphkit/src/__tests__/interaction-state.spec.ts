import { describe, expect, it } from 'vitest';
import { createWorkflowInteractionState } from '../interaction-state.js';
import { createGraphState } from '../graph-state.js';

describe('host interaction state', () => {
  it('switches all global flags, permits independent overrides, and does not restore older values', () => {
    const policy = createWorkflowInteractionState({ nodesConnectable: false }); const observed: boolean[][] = [];
    const off = policy.subscribe(flags => observed.push([flags.nodesDraggable, flags.nodesConnectable, flags.elementsSelectable]));
    policy.setInteractive(false); policy.setInteractive(true); policy.setFlags({ nodesDraggable: false });
    expect(policy.get()).toEqual({ nodesDraggable: false, nodesConnectable: true, elementsSelectable: true });
    expect(observed).toEqual([[false, false, false], [true, true, true], [false, true, true]]);
    off(); policy.setFlags({ elementsSelectable: false }); expect(observed).toHaveLength(3); policy.destroy();
  });
  it('leaves selection unchanged when disabled while explicit removal still works', () => {
    const policy = createWorkflowInteractionState({ elementsSelectable: false });
    const graph = createGraphState({ nodes: [{ id: 'a', selected: true }], edges: [{ id: 'loop', source: 'a', target: 'a', selected: true }] });
    expect(policy.resetSelection(graph)).toBe(false); expect(graph.getNode('a')?.selected).toBe(true); expect(graph.getEdge('loop')?.selected).toBe(true);
    graph.removeSelectedNodes(); expect(graph.getNode('a')?.selected).toBe(false); expect(graph.getEdge('loop')?.selected).toBe(true);
    policy.setFlags({ elementsSelectable: true }); expect(policy.resetSelection(graph)).toBe(true); expect(graph.getEdge('loop')?.selected).toBe(false);
    graph.destroy(); policy.destroy();
  });
  it('delivers ordered isolated reentrant snapshots even if a listener fails', () => {
    const policy = createWorkflowInteractionState(); const received: string[] = []; const error = new Error('observer failed');
    const off = policy.subscribe(flags => { received.push(`first:${flags.nodesDraggable}:${flags.elementsSelectable}`); if (!flags.nodesDraggable && flags.elementsSelectable) { policy.setFlags({ elementsSelectable: false }); throw error; } });
    policy.subscribe(flags => received.push(`second:${flags.nodesDraggable}:${flags.elementsSelectable}`));
    expect(() => policy.setFlags({ nodesDraggable: false })).toThrow(error);
    expect(received).toEqual(['first:false:true', 'second:false:true', 'first:false:false', 'second:false:false']);
    off(); policy.setInteractive(true); expect(received.at(-1)).toBe('second:true:true'); policy.destroy();
    expect(() => policy.setInteractive(false)).toThrow(/disposed/);
  });
  it('rejects malformed flags without altering state and keeps independent instances', () => {
    const a = createWorkflowInteractionState(); const b = createWorkflowInteractionState();
    expect(() => a.setFlags({ nodesDraggable: 'false' } as never)).toThrow(/flag/);
    expect(() => a.setFlags({ unknown: true } as never)).toThrow(/flag/);
    a.setInteractive(false); expect(b.get().nodesDraggable).toBe(true); expect(Object.isFrozen(b.get())).toBe(true);
    a.destroy(); b.destroy();
  });
});
