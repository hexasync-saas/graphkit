// @vitest-environment jsdom
// F09 evidence: controlled groups, two toggle requests before the host acknowledges either.
// Source rule (workflow-canvas src/vue/lifecycle.ts:841-845): toggleGroup emits { expanded: !group.expanded } read from
// the consumer's last committed graph (`nodes`, assigned only at lifecycle.ts:411 when a graph arrives); it never flips
// `expanded` itself (types.ts:44-48). The button (components/group-frame.ts:107-111,143) and key (keys.ts:367) both call
// it, and aria-expanded renders the committed value. So two unacknowledged toggles of a collapsed group both emit true.
import { expect, it } from 'vitest';
import { createWorkflowCanvas } from '../canvas.js';

it('derives each unacknowledged controlled toggle from the committed state, as the source does', () => {
  const host = document.createElement('div'); document.body.append(host);
  const nodes = [{ id: 'a', label: 'a', position: { x: 0, y: 0 }, width: 160, height: 80, group: { expanded: false } }];
  const canvas = createWorkflowCanvas(host, { nodes, edges: [] }, { jumps: false });
  try {
    const events: { id: string; expanded: boolean }[] = [];
    canvas.on('groupToggle', event => events.push({ id: event.id, expanded: event.expanded }));
    const first = canvas.requestGroupToggle('a')!; const second = canvas.requestGroupToggle('a')!;
    expect(events).toEqual([{ id: 'a', expanded: true }, { id: 'a', expanded: true }]);
    expect(second).toBeGreaterThan(first);
    expect(canvas.getSnapshot().nodes[0].group?.expanded).toBe(false);
    const toggle = host.querySelector<HTMLButtonElement>('[data-group-toggle]');
    expect(toggle).not.toBeNull();
    expect(toggle!.getAttribute('aria-expanded')).toBe('false');
    // Host acknowledges: the next request derives from the new committed state.
    expect(canvas.applyGroupLayout(second, { nodes: [{ ...nodes[0], group: { expanded: true } }], edges: [] })).toBe(true);
    expect(toggle!.getAttribute('aria-expanded')).toBe('true');
    canvas.requestGroupToggle('a');
    expect(events.at(-1)).toEqual({ id: 'a', expanded: false });
  } finally { canvas.destroy(); host.remove(); }
});
