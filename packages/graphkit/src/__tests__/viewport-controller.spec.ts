import { describe, expect, it } from 'vitest';
import { createViewportController, type ViewportEvent } from '../viewport-controller.js';

describe('viewport controller', () => {
  it.each(['sync', 'pane'] as const)('publishes the committed %s viewport after a cancel listener throws', mode => {
    const controller = createViewportController({ translateExtent: { minX: 0, minY: 0, maxX: 40, maxY: 30 }, pane: { width: 100, height: 100 } });
    const failure = new Error('cancel listener'); const events: ViewportEvent[] = [];
    controller.subscribe(event => { if (event.type === 'cancel') throw failure; }); controller.subscribe(event => events.push(event));
    controller.begin();
    expect(() => mode === 'sync' ? controller.sync({ x: -5, y: 0, zoom: 2 }) : controller.setPane({ width: 200, height: 100 })).toThrow(failure);
    expect(events.map(event => event.type)).toEqual(['start', 'cancel', 'change']); expect(events.at(-1)?.viewport).toEqual(controller.get());
    controller.destroy();
  });
  it.each(['sync', 'pane'] as const)('keeps a reentrant replacement viewport during %s cancellation', mode => {
    const controller = createViewportController({ translateExtent: { minX: 0, minY: 0, maxX: 300, maxY: 300 }, pane: { width: 100, height: 100 } });
    const changes: number[] = []; controller.subscribe(event => { if (event.type === 'cancel') controller.sync({ x: -20, y: 0, zoom: 2 }); if (event.type === 'change') changes.push(event.viewport.x); });
    controller.begin(); if (mode === 'sync') controller.sync({ x: -10, y: 0, zoom: 1 }); else controller.setPane({ width: 400, height: 100 });
    expect(changes).toEqual([-20]); expect(controller.get().x).toBe(-20); controller.destroy();
  });
  it('reports cancellation and change listener errors, including undefined', () => {
    const controller = createViewportController(); const changeFailure = new Error('change listener');
    controller.subscribe(event => { if (event.type === 'cancel') throw undefined; if (event.type === 'change') throw changeFailure; }); controller.begin();
    try { controller.sync({ x: 1, y: 0, zoom: 1 }); throw new Error('expected failure'); } catch (error) { expect(error).toBeInstanceOf(AggregateError); expect((error as AggregateError).errors).toEqual([undefined, changeFailure]); }
    controller.destroy();
  });
  for (const controlled of [false, true]) it(`cleans up a failed start without cancelling a replacement (controlled: ${controlled})`, () => {
    const first = new Error('start failed'); const controller = createViewportController({ controlled }); const events: string[] = [];
    let fail = true; controller.subscribe(event => { events.push(`${event.type}:${event.session}`); if (event.type === 'start' && fail) { fail = false; throw first; } });
    expect(() => controller.begin()).toThrow(first); expect(events).toEqual(['start:1', 'cancel:1']);
    const next = controller.begin(); expect(next).toBe(2); expect(events).toEqual(['start:1', 'cancel:1', 'start:2']);
    expect(controller.propose(next, { x: 5, y: 0, zoom: 1 })).toBe(controlled ? 'proposed' : 'committed'); controller.cancel(next); controller.destroy();

    const reentrant = createViewportController({ controlled }); let replacement = 0;
    reentrant.subscribe(event => { if (event.type === 'start' && event.session === 1) { replacement = reentrant.begin(); throw first; } });
    expect(() => reentrant.begin()).toThrow(first); expect(replacement).toBe(2);
    expect(reentrant.propose(replacement, { x: 5, y: 0, zoom: 1 })).toBe(controlled ? 'proposed' : 'committed'); reentrant.cancel(replacement); reentrant.destroy();
  });

  it('reports both a start listener failure and a cancellation cleanup failure', () => {
    const first = new Error('start failed'); const cleanup = new Error('cancel failed'); const controller = createViewportController();
    controller.subscribe(event => { if (event.type === 'start') throw first; if (event.type === 'cancel') throw cleanup; });
    try { controller.begin(); throw new Error('expected failure'); } catch (error) { expect(error).toBeInstanceOf(AggregateError); expect((error as AggregateError).errors).toEqual([first, cleanup]); }
    controller.destroy();
  });
  it('cleans up a failed start notification queued by a reentrant begin', () => {
    const controller = createViewportController(); const failure = new Error('nested start failed'); const events: string[] = [];
    controller.subscribe(event => {
      events.push(`${event.type}:${event.session}`);
      if (event.type === 'start' && event.session === 1) controller.begin();
      if (event.type === 'start' && event.session === 2) throw failure;
    });
    expect(() => controller.begin()).toThrow(failure);
    expect(events).toEqual(['start:1', 'cancel:1', 'start:2', 'cancel:2']);
    const next = controller.begin(); expect(next).toBe(3); expect(events.at(-1)).toBe('start:3'); controller.cancel(next); controller.destroy();
  });
  it('commits a bounded gesture with ordered phases and detached event snapshots', () => {
    const controller = createViewportController({ minZoom: .5, maxZoom: 2, translateExtent: { minX: 0, minY: 0, maxX: 300, maxY: 200 }, pane: { width: 100, height: 100 } });
    const events: ViewportEvent[] = []; controller.subscribe(event => events.push(event));
    const input = new Event('pointerdown'); const id = controller.begin(input);
    expect(controller.propose(id, { x: 20, y: -800, zoom: 3 }, input)).toBe('committed');
    expect(controller.get()).toEqual({ x: 0, y: -300, zoom: 2 });
    expect(controller.end(id)).toBe(true);
    expect(events.map(event => event.type)).toEqual(['start', 'change', 'end']);
    expect(events[1]).toMatchObject({ outcome: 'committed', nativeEvent: input, viewport: { x: 0, y: -300, zoom: 2 } });
    expect(Object.isFrozen(events[1]!.viewport)).toBe(true);
    expect(controller.propose(id, { x: 0, y: 0, zoom: 1 })).toBe('cancelled');
    controller.destroy();
  });
  it('centers a viewport larger than the extent and reclamps when the pane changes', () => {
    const controller = createViewportController({ translateExtent: { minX: 0, minY: 0, maxX: 40, maxY: 30 }, pane: { width: 100, height: 100 } });
    expect(controller.get()).toEqual({ x: 30, y: 35, zoom: 1 });
    const events: ViewportEvent[] = []; controller.subscribe(event => events.push(event));
    controller.setPane({ width: 200, height: 100 });
    expect(controller.get()).toEqual({ x: 80, y: 35, zoom: 1 }); expect(events[0]).toMatchObject({ type: 'change', session: 0 });
  });
  it('normalizes hypothetical state against the latest pane without events or changing an active gesture', () => {
    let requests = 0; const controller = createViewportController({ minZoom: .5, maxZoom: 2, translateExtent: { minX: 0, minY: 0, maxX: 300, maxY: 200 }, pane: { width: 100, height: 100 }, request: () => { requests++; return 'accept'; } });
    const events: ViewportEvent[] = []; controller.subscribe(event => events.push(event)); const id = controller.begin();
    const original = controller.get(); const proposed = { x: -900, y: 100, zoom: 5 };
    expect(controller.normalize(proposed)).toEqual({ x: -500, y: 0, zoom: 2 });
    expect(proposed).toEqual({ x: -900, y: 100, zoom: 5 }); expect(controller.get()).toEqual(original);
    expect(events.map(event => event.type)).toEqual(['start']); expect(requests).toBe(0);
    expect(() => controller.normalize({ x: 0, y: 0, zoom: 0 })).toThrow(/viewport/i);
    expect(controller.normalize({ x: 100, y: 100, zoom: .1 }, { width: 500, height: 300 })).toEqual({ x: 175, y: 100, zoom: .5 });
    expect(controller.normalize({ x: 100, y: 100, zoom: .1 })).toEqual({ x: 0, y: 0, zoom: .5 });
    expect(() => controller.normalize(proposed, { width: -1, height: 100 })).toThrow(/pane/i);
    expect(controller.get()).toEqual(original); expect(events.map(event => event.type)).toEqual(['start']); expect(requests).toBe(0);
    expect(controller.end(id)).toBe(true);
    controller.setPane({ width: 500, height: 300 });
    const afterResize = controller.get(); const eventCount = events.length;
    expect(controller.normalize({ x: 100, y: 100, zoom: .1 })).toEqual({ x: 175, y: 100, zoom: .5 });
    expect(controller.get()).toEqual(afterResize); expect(events).toHaveLength(eventCount); expect(requests).toBe(0);
    controller.destroy(); expect(() => controller.normalize({ x: 0, y: 0, zoom: 1 })).toThrow(/disposed/i);
  });
  it.each(['reject', 'defer'] as const)('does not apply a %s decision', decision => {
    const controller = createViewportController({ request: () => decision });
    const events: ViewportEvent[] = []; controller.subscribe(event => events.push(event));
    const id = controller.begin(); expect(controller.propose(id, { x: 3, y: 4, zoom: 1 })).toBe(decision === 'reject' ? 'cancelled' : 'proposed');
    expect(controller.get()).toEqual({ x: 0, y: 0, zoom: 1 }); expect(events[1]?.proposed).toEqual({ x: 3, y: 4, zoom: 1 });
    expect(controller.cancel(id)).toBe(true); expect(events.at(-1)?.type).toBe('cancel');
  });
  it('supports controlled proposals and synchronous host acceptance without losing updates', () => {
    const proposed = { x: 12, y: 13, zoom: 1 }; let accept = false;
    const controller = createViewportController({ controlled: true, request: next => { if (accept) controller.sync(next); return 'accept'; } });
    const id = controller.begin(); expect(controller.propose(id, proposed)).toBe('proposed'); expect(controller.get().x).toBe(0);
    accept = true; expect(controller.propose(id, proposed)).toBe('committed'); expect(controller.get()).toEqual(proposed); expect(controller.end(id)).toBe(true);
  });
  it('does not overwrite a reentrant host update and ignores stale sessions', () => {
    const controller = createViewportController({ request: () => { controller.sync({ x: 90, y: 0, zoom: 1 }); return 'accept'; } });
    const events: ViewportEvent[] = []; controller.subscribe(event => events.push(event)); const id = controller.begin();
    expect(controller.propose(id, { x: 20, y: 0, zoom: 1 })).toBe('cancelled');
    expect(controller.get().x).toBe(90); expect(events.map(event => event.type)).toEqual(['start', 'cancel', 'change']);
    expect(controller.end(id)).toBe(false); expect(controller.propose(id, { x: 2, y: 0, zoom: 1 })).toBe('cancelled');
  });
  it('does not let an older reentrant proposal overwrite a newer one', () => {
    let nested = false; let session = 0;
    const controller = createViewportController({ request: () => { if (!nested) { nested = true; expect(controller.propose(session, { x: 50, y: 0, zoom: 1 })).toBe('committed'); } return 'accept'; } });
    session = controller.begin();
    expect(controller.propose(session, { x: 10, y: 0, zoom: 1 })).toBe('cancelled');
    expect(controller.get().x).toBe(50); expect(controller.end(session)).toBe(true);
  });
  it('delivers reentrant sync after the current notification to all listeners and supports disposal', () => {
    const controller = createViewportController(); const events: string[] = [];
    controller.subscribe(event => { events.push(`first:${event.type}:${event.viewport.x}`); if (event.type === 'change' && event.session !== 0) controller.sync({ x: 50, y: 0, zoom: 1 }); });
    controller.subscribe(event => events.push(`second:${event.type}:${event.viewport.x}`));
    const id = controller.begin(); controller.propose(id, { x: 2, y: 0, zoom: 1 });
    expect(events).toEqual(['first:start:0', 'second:start:0', 'first:change:2', 'second:change:2', 'first:cancel:50', 'second:cancel:50', 'first:change:50', 'second:change:50']);
    controller.destroy(); controller.destroy(); expect(() => controller.begin()).toThrow(/disposed/);
  });
  it('rejects invalid numeric limits, input and pane without changing current state', () => {
    expect(() => createViewportController({ minZoom: 2, maxZoom: 1 })).toThrow(/bounds/);
    expect(() => createViewportController({ translateExtent: { minX: 2, maxX: 1, minY: 0, maxY: 2 } })).toThrow(/extent/);
    const controller = createViewportController(); const id = controller.begin();
    expect(() => controller.propose(id, { x: NaN, y: 0, zoom: 1 })).toThrow(/viewport/);
    expect(() => controller.setPane({ width: -1, height: 1 })).toThrow(/pane/); expect(controller.get()).toEqual({ x: 0, y: 0, zoom: 1 });
  });
  it('drains reentrant events in order after a listener error and clears the queue for later events', () => {
    const controller = createViewportController(); const delivered: string[] = []; const failure = new Error('listener failed');
    const unsubscribe = controller.subscribe(event => {
      delivered.push(`first:${event.viewport.x}`);
      if (event.viewport.x === 1) {
        for (let x = 2; x <= 100; x++) controller.sync({ x, y: 0, zoom: 1 });
        throw failure;
      }
    });
    controller.subscribe(event => delivered.push(`second:${event.viewport.x}`));
    expect(() => controller.sync({ x: 1, y: 0, zoom: 1 })).toThrow(failure);
    expect(delivered).toEqual(Array.from({ length: 100 }, (_, index) => [`first:${index + 1}`, `second:${index + 1}`]).flat());
    unsubscribe(); controller.sync({ x: 101, y: 0, zoom: 1 });
    expect(delivered.slice(-1)).toEqual(['second:101']); expect(delivered).toHaveLength(201);
    controller.destroy();
  });
});

it('updates host policy atomically, reclamps using the current pane, and cancels an active gesture', () => {
  const controller = createViewportController({ pane: { width: 100, height: 80 }, controlled: true }); const events: ViewportEvent[] = [];
  controller.subscribe(event => events.push(event)); const id = controller.begin();
  const extent = { minX: 0, minY: 0, maxX: 40, maxY: 20 };
  controller.setPolicy({ minZoom: 2, maxZoom: 3, translateExtent: extent }); extent.maxX = 999;
  expect(controller.get()).toEqual({ x: 10, y: 20, zoom: 2 }); expect(controller.getPolicy().translateExtent?.maxX).toBe(40);
  expect(events.map(event => event.type)).toEqual(['start', 'cancel', 'change']); expect(controller.end(id)).toBe(false);
  controller.setPane({ width: 200, height: 80 }); expect(controller.get().x).toBe(60);
  controller.setPolicy({ translateExtent: null }); expect(controller.getPolicy().translateExtent).toBeUndefined();
  expect(controller.normalize({ x: 1000, y: 1000, zoom: 1 })).toEqual({ x: 1000, y: 1000, zoom: 2 }); controller.destroy();
});

it('rejects invalid policy updates without changing viewport, policy, or active session', () => {
  const controller = createViewportController({ minZoom: .5, maxZoom: 2 }); const events: ViewportEvent[] = []; controller.subscribe(event => events.push(event));
  const id = controller.begin(); const before = controller.getPolicy();
  expect(() => controller.setPolicy({ minZoom: 3 })).toThrow(/bounds/i);
  expect(() => controller.setPolicy({ translateExtent: { minX: 2, maxX: 1, minY: 0, maxY: 1 } })).toThrow(/extent/i);
  expect(controller.getPolicy()).toEqual(before); expect(controller.get()).toEqual({ x: 0, y: 0, zoom: 1 }); expect(events.map(event => event.type)).toEqual(['start']);
  expect(controller.end(id)).toBe(true); controller.destroy();
});

it('does not apply an older gesture proposal over a reentrant host policy update', () => {
  let controller: ReturnType<typeof createViewportController>;
  controller = createViewportController({ request: () => { controller.setPolicy({ maxZoom: .5 }); return 'accept'; } });
  const events: ViewportEvent[] = []; controller.subscribe(event => events.push(event)); const id = controller.begin();
  expect(controller.propose(id, { x: 10, y: 0, zoom: 2 })).toBe('cancelled');
  expect(controller.get()).toEqual({ x: 0, y: 0, zoom: .5 }); expect(controller.getPolicy().maxZoom).toBe(.5);
  expect(events.map(event => event.type)).toEqual(['start', 'cancel', 'change']); controller.destroy();
});

it('preserves a newer policy applied by a cancellation listener without duplicate change events', () => {
  const controller = createViewportController(); const events: ViewportEvent[] = [];
  controller.subscribe(event => { events.push(event); if (event.type === 'cancel') controller.setPolicy({ maxZoom: .25 }); });
  controller.begin(); controller.setPolicy({ maxZoom: .5 });
  expect(controller.getPolicy().maxZoom).toBe(.25); expect(controller.get().zoom).toBe(.25);
  expect(events.map(event => [event.type, event.viewport.zoom])).toEqual([['start', 1], ['cancel', .5], ['change', .25]]);
  controller.destroy();
});

it('supplies serializable per-instance proposal identity and rejects a mismatched synchronous acknowledgment', () => {
  const ids: string[] = []; let wrong = true;
  const controller = createViewportController({ controlled: true, request(next, context) { ids.push(context.proposalId); controller.sync(next, { proposalId: wrong ? 'wrong' : context.proposalId }); return 'accept'; } });
  const first = controller.begin(); expect(controller.propose(first, { x: 10, y: 0, zoom: 1 })).toBe('cancelled');
  expect(controller.get().x).toBe(10);
  wrong = false; const second = controller.begin(); expect(controller.propose(second, { x: 20, y: 0, zoom: 1 })).toBe('committed');
  expect(typeof ids[0]).toBe('string'); expect(ids[0]).not.toBe(ids[1]); expect(JSON.parse(JSON.stringify(ids))).toEqual(ids);
  let otherId = ''; const other = createViewportController({ request(_next, context) { otherId = context.proposalId; return 'defer'; } });
  const session = other.begin(); other.propose(session, { x: 10, y: 0, zoom: 1 }); expect(otherId).not.toBe(ids[0]);
  controller.destroy(); other.destroy();
});

it('converts pane-relative points and flow coordinates without a canvas, including grid snapping', async () => {
  const { pointToRendererPoint, rendererPointToPoint } = await import('../viewport-controller.js');
  const transform = [100, -20, 2] as const; const flow = pointToRendererPoint({ x: 115, y: 1 }, transform);
  expect(flow).toEqual({ x: 7.5, y: 10.5 }); expect(rendererPointToPoint(flow, transform)).toEqual({ x: 115, y: 1 });
  expect(pointToRendererPoint({ x: 115, y: 1 }, transform, true, [5, 4])).toEqual({ x: 10, y: 12 });
  expect(pointToRendererPoint({ x: -6, y: -4 }, [0, 0, 1], true, [5, 3])).toEqual({ x: -5, y: -3 });
});

it('cancels a proposal when its request disposes the controller without hiding host errors', () => {
  let controller = createViewportController({ request: () => { controller.destroy(); return 'reject'; } });
  const events: string[] = []; controller.subscribe(event => events.push(event.type)); const session = controller.begin();
  expect(controller.propose(session, { x: 10, y: 0, zoom: 1 })).toBe('cancelled');
  expect(events).toEqual(['start']); expect(() => controller.propose(session, { x: 10, y: 0, zoom: 1 })).toThrow(/disposed/);
  const failure = new Error('host failure'); controller = createViewportController({ request: () => { controller.destroy(); throw failure; } });
  const second = controller.begin(); expect(() => controller.propose(second, { x: 10, y: 0, zoom: 1 })).toThrow(failure);
});

it('normalizes snapped zero without changing unsnapped coordinates', async () => {
  const {pointToRendererPoint}=await import('../viewport-controller.js');
  const snapped=pointToRendererPoint({x:-2,y:-0.1},[0,0,1],true,[15,15]);
  expect(Object.is(snapped.x,-0)).toBe(false);expect(Object.is(snapped.y,-0)).toBe(false);
  expect(pointToRendererPoint({x:-2,y:-0.1},[0,0,1],false,[15,15])).toEqual({x:-2,y:-0.1});
  expect(Number.isNaN(pointToRendererPoint({x:0,y:1},[0,0,1],true,[0,1]).x)).toBe(true);
});
