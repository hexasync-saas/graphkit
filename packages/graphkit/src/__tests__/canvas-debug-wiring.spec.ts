// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import {
  createWorkflowCanvas,
  type WorkflowCanvas,
  type WorkflowCanvasOptions,
} from '../canvas.js';
import type { WorkflowDebugEvent } from '../canvas-debug.js';

type DebugOptions = {
  enabled?: boolean;
  sink(event: WorkflowDebugEvent, payload?: unknown): void;
  includePayload?: boolean;
  includeHighFrequency?: boolean;
  sanitize?: (event: WorkflowDebugEvent, payload: unknown) => unknown;
};
type DebugCanvas = WorkflowCanvas & { setDebugEnabled(enabled: boolean): void };
function mount(debug?: DebugOptions) {
  const host = document.createElement('div');
  document.body.append(host);
  const options = debug ? ({ debug } as unknown as WorkflowCanvasOptions) : {};
  const canvas = createWorkflowCanvas(
    host,
    {
      nodes: [
        {
          id: 'n',
          label: 'Node',
          data: { secret: 'private-data' },
          position: { x: 0, y: 0 },
        },
      ],
      edges: [],
    },
    options,
  ) as DebugCanvas;
  return {
    canvas,
    host,
    node: host.querySelector<HTMLElement>('[data-node-id="n"]')!,
  };
}
afterEach(() => {
  vi.restoreAllMocks();
  document.body.replaceChildren();
});

it('does not log or forward data by default and rejects enabling without a host sink', () => {
  const log = vi.spyOn(console, 'log');
  const { canvas, node } = mount();
  node.click();
  expect(log).not.toHaveBeenCalled();
  expect(typeof canvas.setDebugEnabled).toBe('function');
  expect(() => canvas.setDebugEnabled(true)).toThrow(/sink|debug/i);
  canvas.destroy();
});

it('enables an explicit sink at runtime with payload-free default and isolates instances', () => {
  const sink = vi.fn();
  const otherSink = vi.fn();
  const first = mount({ sink });
  const other = mount({ sink: otherSink, enabled: true });
  first.node.click();
  expect(sink).not.toHaveBeenCalled();
  expect(otherSink).not.toHaveBeenCalled();
  first.canvas.setDebugEnabled(true);
  first.node.click();
  expect(sink.mock.calls).toContainEqual(['nodeClick']);
  expect(sink.mock.calls.every((args) => args.length === 1)).toBe(true);
  expect(otherSink).not.toHaveBeenCalled();
  first.canvas.lifecycle.reportError({
    code: 'EXAMPLE',
    stage: 'test',
    message: 'private-error-data',
  });
  expect(sink.mock.calls).toContainEqual(['error']);
  expect(sink.mock.calls.every((args) => args.length === 1)).toBe(true);
  first.canvas.setDebugEnabled(false);
  const before = sink.mock.calls.length;
  first.node.click();
  expect(sink).toHaveBeenCalledTimes(before);
  other.node.click();
  expect(otherSink.mock.calls).toContainEqual(['nodeClick']);
  first.canvas.destroy();
  expect(() => first.canvas.setDebugEnabled(true)).toThrow(
    /destroyed|disposed/i,
  );
  other.canvas.destroy();
});

it('passes explicitly opted-in payload to the host sink and cleans up on destroy', () => {
  const sink = vi.fn();
  const { canvas, node } = mount({ enabled: true, sink, includePayload: true });
  node.click();
  const event = sink.mock.calls.find(([name]) => name === 'nodeClick')?.[1];
  expect(event).toMatchObject({
    type: 'nodeClick',
    target: { node: { data: { secret: 'private-data' } } },
  });
  canvas.destroy();
  const count = sink.mock.calls.length;
  node.click();
  expect(sink).toHaveBeenCalledTimes(count);
});

it('uses a host sanitizer before the sink and honours runtime disable', () => {
  const sink = vi.fn();
  const sanitize = vi.fn(() => ({ safe: true }));
  const { canvas, node } = mount({ enabled: true, sink, sanitize });
  node.click();
  expect(sanitize).toHaveBeenCalled();
  expect(sink).toHaveBeenCalledWith('nodeClick', { safe: true });
  canvas.setDebugEnabled(false);
  const before = sink.mock.calls.length;
  node.click();
  expect(sink).toHaveBeenCalledTimes(before);
  canvas.destroy();
});

it('observes initialization and constructor diagnostics when initially enabled', async () => {
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(800);
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(400);
  const sink = vi.fn();
  const host = document.createElement('div');
  document.body.append(host);
  const options = {
    debug: { enabled: true, sink },
  } as unknown as WorkflowCanvasOptions;
  const canvas = createWorkflowCanvas(
    host,
    {
      nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 } }],
      edges: [{ id: 'e', source: 'missing', target: 'a' }],
    },
    options,
  ) as DebugCanvas;
  await Promise.resolve();
  await Promise.resolve();
  expect(sink.mock.calls).toContainEqual(['error']);
  expect(sink.mock.calls).toContainEqual(['init']);
  expect(sink.mock.calls.every((args) => args.length === 1)).toBe(true);
  canvas.destroy();
});

it('supports reentrant disabling and disposal from a host sink', () => {
  let canvas!: DebugCanvas;
  const sink = vi.fn((event: WorkflowDebugEvent) => {
    if (event === 'nodeClick') canvas.setDebugEnabled(false);
  });
  const mounted = mount({ sink, enabled: true });
  canvas = mounted.canvas;
  mounted.node.click();
  const count = sink.mock.calls.length;
  mounted.node.click();
  expect(sink).toHaveBeenCalledTimes(count);
  canvas.destroy();
  let other!: DebugCanvas;
  const disposeOnClick = vi.fn((event: WorkflowDebugEvent) => {
    if (event === 'nodeClick') other.destroy();
  });
  const second = mount({ sink: disposeOnClick, enabled: true });
  other = second.canvas;
  second.node.click();
  expect(() => other.setDebugEnabled(true)).toThrow(/destroyed|disposed/i);
});

it('cleans the host if the initial diagnostic sink throws and preserves onDiagnostic delivery', () => {
  const host = document.createElement('div');
  document.body.append(host);
  const diagnostic = vi.fn();
  const failure = new Error('host sink failure');
  const options = {
    onDiagnostic: diagnostic,
    debug: {
      enabled: true,
      sink: () => {
        throw failure;
      },
    },
  } as unknown as WorkflowCanvasOptions;
  expect(() =>
    createWorkflowCanvas(
      host,
      {
        nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 } }],
        edges: [{ id: 'e', source: 'missing', target: 'a' }],
      },
      options,
    ),
  ).toThrow(failure);
  expect(diagnostic).toHaveBeenCalledWith(
    expect.objectContaining({ code: 'EDGE_SOURCE_MISSING' }),
  );
  expect(host.querySelector('.graphkit-canvas')).toBeNull();
});
