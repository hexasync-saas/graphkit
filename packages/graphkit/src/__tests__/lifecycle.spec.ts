import { describe, expect, it } from 'vitest';
import { createWorkflowLifecycle } from '../lifecycle.js';

describe('workflow lifecycle', () => {
  it('replays current state and emits viewport readiness only once after valid dimensions', () => {
    const lifecycle = createWorkflowLifecycle();
    const events: string[] = [];
    lifecycle.subscribe((event) => events.push(event.type), { replay: true });
    expect(() => lifecycle.setViewportSize(100, 100)).toThrow(/not mounted/);
    lifecycle.mount();
    lifecycle.setViewportSize(0, 100);
    lifecycle.setViewportSize(NaN, 100);
    expect(lifecycle.getSnapshot().viewportReady).toBe(false);
    lifecycle.setViewportSize(640, 480);
    lifecycle.setViewportSize(0, 0);
    expect(lifecycle.getSnapshot()).toMatchObject({ viewport: null, viewportReady: true });
    lifecycle.setViewportSize(800, 600);
    expect(events).toEqual(['snapshot', 'mounted', 'viewportReady', 'changed', 'changed']);
    const late: string[] = [];
    lifecycle.subscribe((event) => late.push(event.type), { replay: true });
    expect(late).toEqual(['snapshot']);
    lifecycle.dispose();
  });

  it('requires node dimensions and resolved handle bounds, and invalidates measurement when graph changes', () => {
    const lifecycle = createWorkflowLifecycle(); lifecycle.mount();
    const events: string[] = [];
    lifecycle.subscribe((event) => events.push(event.type));
    lifecycle.setNodeMeasurements([]);
    lifecycle.setNodeMeasurements([{ id: 'a', width: 100, height: 50 }]);
    expect(lifecycle.getSnapshot().nodesMeasured).toBe(false);
    lifecycle.setNodeMeasurements([{ id: 'a', width: 100, height: 0, handleBoundsResolved: true }]);
    expect(lifecycle.getSnapshot().nodesMeasured).toBe(false);
    lifecycle.setNodeMeasurements([{ id: 'a', width: 100, height: 50, handleBoundsResolved: true }, { id: 'hidden', hidden: true }]);
    expect(lifecycle.getSnapshot().nodesMeasured).toBe(true);
    lifecycle.setNodeMeasurements([{ id: 'a', width: 100, height: 50, handleBoundsResolved: true }, { id: 'b' }]);
    expect(lifecycle.getSnapshot().nodesMeasured).toBe(false);
    expect(events).toEqual(['nodesMeasured', 'changed']);
    expect(() => lifecycle.setNodeMeasurements([{ id: 'x' }, { id: 'x' }])).toThrow(/duplicate/i);
  });

  it('delivers isolated diagnostics and disposal once and rejects later operations', () => {
    const first = createWorkflowLifecycle(); const second = createWorkflowLifecycle();
    const received: string[] = [];
    const unsubscribe = first.subscribe((event) => { received.push(event.type); if (event.type === 'error') expect(event.diagnostic).toEqual({ code: 'E_RENDER', message: 'Render failed', stage: 'node', elementId: 'a' }); });
    first.reportError({ code: 'E_RENDER', message: 'Render failed', stage: 'node', elementId: 'a' });
    first.dispose(); first.dispose(); unsubscribe(); unsubscribe();
    expect(received).toEqual(['error', 'disposed']);
    expect(() => first.mount()).toThrow(/disposed/);
    expect(() => first.reportError({ code: 'E', stage: 'x', message: 'x' })).toThrow(/disposed/);
    second.mount(); expect(second.getSnapshot().phase).toBe('mounted');
  });

  it('delivers disposal once even when called reentrantly and suppresses queued readiness', () => {
    const lifecycle = createWorkflowLifecycle(); const seen: string[] = [];
    lifecycle.subscribe((event) => {
      seen.push(`a:${event.type}`);
      if (event.type === 'mounted') { lifecycle.setViewportSize(100, 100); lifecycle.dispose(); }
    });
    lifecycle.subscribe((event) => seen.push(`b:${event.type}`));
    lifecycle.mount();
    expect(seen).toEqual(['a:mounted', 'a:disposed', 'b:disposed']);
    expect(lifecycle.getSnapshot().phase).toBe('disposed');
  });

  it('cleans up subscribers even if a disposal listener throws', () => {
    const lifecycle = createWorkflowLifecycle(); let calls = 0;
    lifecycle.subscribe((event) => { if (event.type === 'disposed') throw new Error('listener failure'); });
    lifecycle.subscribe((event) => { if (event.type === 'disposed') calls++; });
    expect(() => lifecycle.dispose()).toThrow('listener failure');
    lifecycle.dispose();
    expect(calls).toBe(1);
  });
});
