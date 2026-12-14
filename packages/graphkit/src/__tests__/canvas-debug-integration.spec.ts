// @vitest-environment jsdom
import { expect, it, vi } from 'vitest';
import { createWorkflowCanvas } from '../canvas.js';
import { createWorkflowDebugObserver } from '../canvas-debug.js';
it('subscribes to a real canvas without forwarding its host-owned graph or native event by default', () => {
  const host = document.createElement('div');
  document.body.append(host);
  const canvas = createWorkflowCanvas(host, {
    nodes: [
      {
        id: 'private-id',
        label: 'A',
        data: { secret: 'private-data' },
        position: { x: 0, y: 0 },
      },
    ],
    edges: [],
  });
  const sink = vi.fn();
  const debug = createWorkflowDebugObserver(canvas, sink);
  debug.setEnabled(true);
  host.querySelector<HTMLElement>('[data-node-id]')!.click();
  expect(sink.mock.calls).toContainEqual(['nodeClick']);
  expect(sink.mock.calls.every((call) => call.length === 1)).toBe(true);
  debug.destroy();
  const count = sink.mock.calls.length;
  host.querySelector<HTMLElement>('[data-node-id]')!.click();
  expect(sink).toHaveBeenCalledTimes(count);
  canvas.destroy();
  host.remove();
});
