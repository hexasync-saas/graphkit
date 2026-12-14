// @vitest-environment jsdom
import { expect, it, vi } from 'vitest';
import { createWorkflowCanvas } from '../canvas.js';

it.each([false, true])('recovers from a dock failure during layout setup and allows retry (controlled=%s)', async controlled => {
  const host = document.createElement('div'); document.body.append(host);
  const failure = new Error('dock update failed'); const onError = vi.fn(); const outcomes: string[] = []; let fail = true;
  const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'A', position: { x: 50, y: 50 }, width: 40, height: 40 }], edges: [] }, {
    controlled: { nodes: controlled }, viewerActions: { dockRenderer: () => ({ update(context) { if (context.layoutPending && fail) { fail = false; throw failure; } }, dispose() {} }), onError, onLayoutOutcome: outcome => outcomes.push(outcome) },
  });
  const button = host.querySelector<HTMLButtonElement>('button[title="Auto layout"]')!;
  try {
    button.click(); await vi.waitFor(() => expect(onError).toHaveBeenCalledOnce()); expect(onError.mock.calls[0]![0]).toBe(failure); expect(button.disabled).toBe(false);
    button.click(); await vi.waitFor(() => expect(outcomes.length).toBe(1)); await vi.waitFor(() => expect(button.disabled).toBe(false));
    expect(outcomes[0]).toBe(controlled ? 'proposed' : 'committed');
  } finally { canvas.destroy(); host.remove(); }
});

it('keeps the reentrant retry as the current layout during dock setup', async () => {
  const host = document.createElement('div'); document.body.append(host); const outcomes: string[] = []; const onError = vi.fn(); let nested = false;
  const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'A', position: { x: 50, y: 50 }, width: 40, height: 40 }], edges: [] }, {
    viewerActions: { dockRenderer: () => ({ update(context) { if (context.layoutPending && !nested) { nested = true; [...host.querySelectorAll('button')].find(button => button.textContent === 'Retry layout')?.click(); } }, dispose() {} }), onError, onLayoutOutcome: outcome => outcomes.push(outcome) },
  });
  try {
    canvas.setStatus({ loading: false, layoutPending: false, firstLayoutComplete: true, layoutFailure: 'error' });
    const button = host.querySelector<HTMLButtonElement>('button[title="Auto layout"]')!; button.click();
    await vi.waitFor(() => expect(outcomes).toEqual(['committed'])); await vi.waitFor(() => expect(button.disabled).toBe(false));
    expect(nested).toBe(true); expect(onError).not.toHaveBeenCalled();
  } finally { canvas.destroy(); host.remove(); }
});

it('reports both setup and cleanup failures while releasing layout controls', async () => {
  const host = document.createElement('div'); document.body.append(host); const onError = vi.fn(); const cleanup = new Error('dock cleanup failed'); let failedSetup = false; let failedCleanup = false;
  const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 }, width: 40, height: 40 }], edges: [] }, {
    viewerActions: { dockRenderer: () => ({ update(context) { if (context.layoutPending && !failedSetup) { failedSetup = true; throw undefined; } if (!context.layoutPending && failedSetup && !failedCleanup) { failedCleanup = true; throw cleanup; } }, dispose() {} }), onError },
  });
  try {
    const button = host.querySelector<HTMLButtonElement>('button[title="Auto layout"]')!; button.click(); await vi.waitFor(() => expect(onError).toHaveBeenCalledOnce());
    const error = onError.mock.calls[0]![0] as AggregateError; expect(error).toBeInstanceOf(AggregateError); expect(error.errors).toEqual([undefined, cleanup]); expect(button.disabled).toBe(false);
  } finally { canvas.destroy(); host.remove(); }
});
