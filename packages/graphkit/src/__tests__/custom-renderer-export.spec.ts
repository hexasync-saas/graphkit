// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { captureWorkflowCustomRenderer } from '../custom-renderer-export.js';

afterEach(() => document.body.replaceChildren());
it.each([true, false])('captures a self-contained custom renderer with connected=%s without touching its lifecycle', connected => {
  const source = document.createElement('div'); source.tabIndex = 0; if (connected) { document.body.append(source); source.focus(); }
  const dispose = vi.fn(); const prepare = vi.fn(() => null); const copy = document.createElement('div');
  const capability = { revision: () => 1, prepare, snapshotForExport: vi.fn(() => ({element: copy, dispose})) };
  const result = captureWorkflowCustomRenderer(source, capability);
  expect(result.element).toBe(copy); expect(source.isConnected).toBe(connected); expect(prepare).not.toHaveBeenCalled();
  if (connected) expect(document.activeElement).toBe(source);
  result.dispose(); result.dispose(); expect(dispose).toHaveBeenCalledTimes(1);
});
it('cleans up and rejects snapshots when renderer revision changes or cancellation happens during capture', () => {
  const source = document.createElement('div'); document.body.append(source); const controller = new AbortController(); let revision = 1; const dispose = vi.fn();
  const capability = { revision: () => revision, prepare: () => null, snapshotForExport: () => { revision++; return {element: document.createElement('div'), dispose}; } };
  expect(() => captureWorkflowCustomRenderer(source, capability)).toThrow(/changed/); expect(dispose).toHaveBeenCalledTimes(1);
  capability.snapshotForExport = () => { controller.abort(); return {element: document.createElement('div'), dispose}; };
  expect(() => captureWorkflowCustomRenderer(source, capability, controller.signal)).toThrow(); expect(dispose).toHaveBeenCalledTimes(2);
});
it('rejects a connected or aliased output and retains snapshot and cleanup errors', () => {
  const source = document.createElement('div'); document.body.append(source); const cleanup = new Error('cleanup');
  const capability = {revision: () => 1, prepare: () => null, snapshotForExport: () => ({element: source, dispose: () => { throw cleanup; }})};
  expect(() => captureWorkflowCustomRenderer(source, capability)).toThrow(AggregateError);
});

it('does not call the serializer if revision inspection reentrantly moves the source', () => {
  const container = document.createElement('div'); const other = document.createElement('div'); const source = document.createElement('div'); container.append(source); document.body.append(container, other)
  const serialize = vi.fn(() => ({ element: document.createElement('div'), dispose() {} }))
  const capability = { revision() { other.append(source); return 1 }, prepare: () => null, snapshotForExport: serialize }
  expect(() => captureWorkflowCustomRenderer(source, capability)).toThrow(/changed/); expect(serialize).not.toHaveBeenCalled(); container.remove(); other.remove()
})
