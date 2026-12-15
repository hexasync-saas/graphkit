// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createWorkflowCanvas } from '@beehexa/graphkit';
import { installDropEditor } from '../../demo/drop-editor-logic.js';
import { bindWorkflowHistory } from '../../demo/history-binding.js';

afterEach(() => { vi.restoreAllMocks(); document.body.replaceChildren(); });
function setup(decision: 'accept' | 'reject' | 'defer' = 'accept', validate?: () => boolean, overrides?: { request?: () => 'accept' | 'reject' | 'defer'; confirm?: () => boolean | Promise<boolean>; transact?: <T>(operation: () => T) => T }) {
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: [
    { id: 'a', label: 'A', position: { x: 0, y: 0 }, handles: [{ id: 'out', kind: 'source', side: 'right' }] },
    { id: 'b', label: 'B', position: { x: 500, y: 0 }, handles: [{ id: 'in', kind: 'target', side: 'left' }] },
  ], edges: [] }, { jumps: false }); canvas.setViewport({ x: 0, y: 0, zoom: 1 });
  const root = host.querySelector<HTMLElement>('.graphkit-canvas')!; const scene = root.querySelector<HTMLElement>('[data-workflow-scene]')!;
  Object.defineProperty(document, 'elementFromPoint', { configurable: true, value: () => scene });
  const history = bindWorkflowHistory(canvas);
  const messages: string[] = []; const editor = installDropEditor({ canvas, container: host, targetId: () => 'b', confirm: overrides?.confirm ?? (() => true), request: overrides?.request ?? (() => decision), validate, transact: overrides?.transact ?? (operation => history.edit(operation)), report: (message) => messages.push(message) });
  const event = (type: string, x: number, y: number) => { const e = new MouseEvent(type, { bubbles: true, button: 0, clientX: x, clientY: y }); Object.defineProperty(e, 'pointerId', { value: 7 }); return e; };
  const drop = (cancel = false) => { host.querySelector<HTMLElement>('[data-node-id="a"] [data-handle-kind="source"]')!.dispatchEvent(event('pointerdown', 0, 0)); root.dispatchEvent(event('pointermove', 250, 180)); root.dispatchEvent(event(cancel ? 'pointercancel' : 'pointerup', 250, 180)); };
  return { canvas, editor, drop, messages, history };
}
describe('drop insertion demo', () => {
  it.each(['validate', 'request', 'transact'] as const)('does not commit after %s destroys the editor', phase => {
    let editor: ReturnType<typeof installDropEditor>;
    const validate = vi.fn(() => { if (phase === 'validate') editor.destroy(); return true; });
    const request = vi.fn(() => { if (phase === 'request') editor.destroy(); return 'accept' as const; });
    const transact = <T>(operation: () => T): T => { if (phase === 'transact') editor.destroy(); return operation(); };
    const setupResult = setup('accept', validate, { request, transact });
    editor = setupResult.editor; editor.insertBetween('a');
    expect(setupResult.canvas.getSnapshot().nodes).toHaveLength(2);
    expect(setupResult.canvas.getSnapshot().edges).toHaveLength(0);
    expect(setupResult.messages).toEqual([]);
    if (phase === 'validate') expect(validate).toHaveBeenCalledTimes(1);
    setupResult.history.dispose(); setupResult.canvas.destroy();
  });
  it('reports host errors without changing the graph', () => {
    const result = setup('accept', () => { throw new Error('validator failed'); });
    result.editor.insertBetween('a');
    expect(result.messages).toEqual(['Could not insert step: validator failed']);
    expect(result.canvas.getSnapshot().nodes).toHaveLength(2);
    result.editor.destroy(); result.history.dispose(); result.canvas.destroy();
  });
  it.each(['return', 'throw'] as const)('does not apply an escaped transaction callback after %s', mode => {
    let escaped: (() => unknown) | undefined;
    const result = setup('accept', undefined, { transact: <T>(operation: () => T): T => {
      escaped = operation;
      if (mode === 'throw') throw new Error('transaction failed');
      return 'cancelled' as T;
    } });
    result.editor.insertBetween('a');
    escaped!();
    expect(result.canvas.getSnapshot().nodes).toHaveLength(2);
    expect(result.canvas.getSnapshot().edges).toHaveLength(0);
    expect(result.messages.at(-1)).toContain(mode === 'throw' ? 'transaction failed' : 'transaction');
    result.editor.destroy(); result.history.dispose(); result.canvas.destroy();
  });
  it('applies a transaction callback at most once', () => {
    let second: unknown;
    const result = setup('accept', undefined, { transact: <T>(operation: () => T): T => { const first = operation(); second = operation(); return first; } });
    result.editor.insertBetween('a');
    expect(result.canvas.getSnapshot().nodes).toHaveLength(3);
    expect(result.canvas.getSnapshot().edges).toHaveLength(2);
    expect(second).toBe('cancelled');
    expect(result.messages).toEqual(['Insert step completed.']);
    result.editor.destroy(); result.history.dispose(); result.canvas.destroy();
  });
  it('rejects a transaction claiming success without applying the edit', () => {
    const result = setup('accept', undefined, { transact: <T>(_operation: () => T): T => 'committed' as T });
    result.editor.insertBetween('a');
    expect(result.canvas.getSnapshot().nodes).toHaveLength(2);
    expect(result.messages.at(-1)).toContain('transaction');
    expect(result.messages.at(-1)).not.toContain('completed');
    result.editor.destroy(); result.history.dispose(); result.canvas.destroy();
  });
  it('reports a transaction outcome that differs from the applied result', () => {
    const result = setup('reject', undefined, { transact: <T>(operation: () => T): T => { operation(); return 'committed' as T; } });
    result.editor.insertBetween('a');
    expect(result.canvas.getSnapshot().nodes).toHaveLength(2);
    expect(result.messages.at(-1)).toContain('transaction');
    expect(result.messages.at(-1)).not.toContain('completed');
    result.editor.destroy(); result.history.dispose(); result.canvas.destroy();
  });
  it('retains a committed edit when the transaction reports a different outcome', () => {
    const result = setup('accept', undefined, { transact: <T>(operation: () => T): T => { operation(); return 'cancelled' as T; } });
    result.editor.insertBetween('a');
    expect(result.canvas.getSnapshot().nodes).toHaveLength(3);
    expect(result.canvas.getSnapshot().edges).toHaveLength(2);
    expect(result.messages.at(-1)).toContain('transaction');
    result.editor.destroy(); result.history.dispose(); result.canvas.destroy();
  });
  it('reports an operation error even if the transaction callback suppresses it', () => {
    const result = setup('accept', undefined, { request: () => { throw new Error('decision failed'); }, transact: <T>(operation: () => T): T => { try { return operation(); } catch { return 'committed' as T; } } });
    result.editor.insertBetween('a');
    expect(result.messages.at(-1)).toContain('decision failed');
    result.editor.destroy(); result.history.dispose(); result.canvas.destroy();
  });
  it('preserves a host graph update made during the decision', () => {
    let canvas: ReturnType<typeof createWorkflowCanvas>;
    const result = setup('accept', undefined, { request: () => { canvas.graphState.updateNode('a', { label: 'Updated by host' }); return 'accept'; } });
    canvas = result.canvas; result.editor.insertBetween('a');
    expect(canvas.getSnapshot().nodes).toHaveLength(2);
    expect(canvas.getSnapshot().nodes[0]?.label).toBe('Updated by host');
    expect(result.messages.at(-1)).toContain('Graph changed during path edit');
    result.editor.destroy(); result.history.dispose(); canvas.destroy();
  });
  it.each(['keyboard', 'pointer'] as const)('records %s insertion for undo and redo', mode => {
    const { canvas, editor, drop, history } = setup();
    if (mode === 'keyboard') editor.insertBetween('a'); else drop();
    expect(canvas.getSnapshot().nodes).toHaveLength(3);
    expect(history.undo(() => 'accept')).toBe('committed');
    expect(canvas.getSnapshot().nodes).toHaveLength(2);
    expect(canvas.getSnapshot().edges).toHaveLength(0);
    expect(history.redo(() => 'accept')).toBe('committed');
    expect(canvas.getSnapshot().nodes).toHaveLength(3);
    expect(canvas.getSnapshot().edges).toHaveLength(2);
    editor.destroy(); history.dispose(); canvas.destroy();
  });
  it.each(['reject', 'defer'] as const)('does not record a %s insertion', decision => {
    const { canvas, editor, history } = setup(decision); editor.insertBetween('a');
    expect(history.history.getStatus().canUndo).toBe(false);
    editor.destroy(); history.dispose(); canvas.destroy();
  });
  it('inserts on blank connection drop and deletes the intermediate step with reconnection', async () => {
    const { canvas, editor, drop, messages } = setup(); drop();
    const graph = canvas.getSnapshot(); expect(graph.nodes).toHaveLength(3); expect(graph.edges).toHaveLength(2);
    const inserted = graph.nodes.find((node) => node.id.startsWith('drop-step-'))!;
    expect(inserted.position).toEqual({ x: 250, y: 180 }); expect(graph.edges.map((edge) => [edge.source, edge.target])).toEqual([['a', inserted.id], [inserted.id, 'b']]);
    canvas.graphState.proposeChanges({ nodes: [{ type: 'select', id: inserted.id, selected: true }] }); await editor.deleteSelected();
    expect(canvas.getSnapshot().nodes).toHaveLength(2); expect(canvas.getSnapshot().edges.map((edge) => [edge.source, edge.target])).toEqual([['a', 'b']]);
    expect(messages).toEqual(['Insert step completed.', 'Delete and reconnect completed.']); editor.destroy(); canvas.destroy();
  });
  it.each(['reject', 'defer'] as const)('does not mutate state when host decision is %s', (decision) => {
    const { canvas, editor, drop, messages } = setup(decision); drop();
    expect(canvas.getSnapshot().nodes).toHaveLength(2); expect(canvas.getSnapshot().edges).toHaveLength(0);
    expect(messages[0]).toContain(decision === 'reject' ? 'cancelled' : 'proposed'); editor.destroy(); canvas.destroy();
  });
  it('does not insert when pointer gesture is cancelled', () => {
    const { canvas, editor, drop, messages } = setup(); drop(true);
    expect(canvas.getSnapshot().nodes).toHaveLength(2); expect(messages).toEqual([]); editor.destroy(); canvas.destroy();
  });
  it('deletes a selected endpoint without reconnecting', async () => {
    const { canvas, editor, messages, history } = setup();
    canvas.graphState.proposeChanges({ nodes: [{ type: 'select', id: 'a', selected: true }] }); await editor.deleteSelected();
    expect(canvas.getSnapshot().nodes).toHaveLength(1); expect(messages.at(-1)).toContain('completed');
    expect(history.undo(() => 'accept')).toBe('committed'); expect(canvas.getSnapshot().nodes).toHaveLength(2);
    editor.destroy(); history.dispose(); canvas.destroy();
  });
  it.each(['accept', 'reject', 'defer'] as const)('deletes a selected edge with decision %s', async decision => {
    const { canvas, editor, history } = setup(decision);
    canvas.graphState.addEdge({ id: 'ab', source: 'a', target: 'b', selected: true });
    await editor.deleteSelected();
    expect(canvas.getSnapshot().edges).toHaveLength(decision === 'accept' ? 0 : 1);
    if (decision === 'accept') { expect(history.undo(() => 'accept')).toBe('committed'); expect(canvas.getSnapshot().edges).toHaveLength(1); }
    else expect(history.history.getStatus().canUndo).toBe(false);
    editor.destroy(); history.dispose(); canvas.destroy();
  });
  it('deletes multiple selected nodes and incident edges without reconnecting', async () => {
    const { canvas, editor, history } = setup();
    canvas.graphState.addEdge({ id: 'ab', source: 'a', target: 'b' });
    canvas.graphState.proposeChanges({ nodes: [{ type: 'select', id: 'a', selected: true }, { type: 'select', id: 'b', selected: true }] });
    await editor.deleteSelected(); expect(canvas.getSnapshot().nodes).toHaveLength(0); expect(canvas.getSnapshot().edges).toHaveLength(0);
    expect(history.undo(() => 'accept')).toBe('committed'); expect(canvas.getSnapshot().nodes).toHaveLength(2); expect(canvas.getSnapshot().edges).toHaveLength(1);
    editor.destroy(); history.dispose(); canvas.destroy();
  });
  it.each(['accept', 'reject', 'defer'] as const)('handles mixed node and independent edge selection with decision %s', async decision => {
    const { canvas, editor, history } = setup(decision);
    canvas.graphState.addNode({ id: 'c', label: 'C', position: { x: 800, y: 0 } });
    canvas.graphState.addEdge({ id: 'ab', source: 'a', target: 'b' });
    canvas.graphState.addEdge({ id: 'bc', source: 'b', target: 'c', selected: true });
    canvas.graphState.proposeChanges({ nodes: [{ type: 'select', id: 'a', selected: true }] });
    await editor.deleteSelected();
    const graph = canvas.getSnapshot();
    expect(graph.nodes.map(node => node.id)).toEqual(decision === 'accept' ? ['b', 'c'] : ['a', 'b', 'c']);
    expect(graph.edges.map(edge => edge.id)).toEqual(decision === 'accept' ? [] : ['ab', 'bc']);
    if (decision === 'accept') {
      expect(history.undo(() => 'accept')).toBe('committed');
      expect(canvas.getSnapshot().nodes.map(node => node.id)).toEqual(['a', 'b', 'c']);
      expect(canvas.getSnapshot().edges.map(edge => edge.id)).toEqual(['ab', 'bc']);
    } else expect(history.history.getStatus().canUndo).toBe(false);
    editor.destroy(); history.dispose(); canvas.destroy();
  });
  it('does not delete after destruction while confirmation is pending', async () => {
    let resolveConfirm!: (value: boolean) => void;
    const result = setup('accept', undefined, { confirm: () => new Promise(resolve => { resolveConfirm = resolve; }) });
    result.canvas.graphState.addEdge({ id: 'ab', source: 'a', target: 'b', selected: true });
    const deletion = result.editor.deleteSelected(); await Promise.resolve(); result.editor.destroy(); resolveConfirm(true); await deletion;
    expect(result.canvas.getSnapshot().edges).toHaveLength(1); expect(result.history.history.getStatus().canUndo).toBe(false);
    result.history.dispose(); result.canvas.destroy();
  });
  it('does not delete a stale selection after the host changes the graph during confirmation', async () => {
    let resolveConfirm!: (value: boolean) => void;
    const result = setup('accept', undefined, { confirm: () => new Promise(resolve => { resolveConfirm = resolve; }) });
    result.canvas.graphState.addEdge({ id: 'ab', source: 'a', target: 'b', selected: true });
    const deletion = result.editor.deleteSelected(); await Promise.resolve(); result.canvas.graphState.updateNode('a', { label: 'Host update' }); resolveConfirm(true); await deletion;
    expect(result.canvas.getSnapshot().edges).toHaveLength(1); expect(result.canvas.getSnapshot().nodes[0]?.label).toBe('Host update'); expect(result.messages.at(-1)).toContain('Graph changed');
    result.editor.destroy(); result.history.dispose(); result.canvas.destroy();
  });

  it.each(['accept', 'reject', 'defer'] as const)('offers keyboard insertion with host decision %s', (decision) => {
    const { canvas, editor, messages } = setup(decision); editor.insertBetween('a');
    expect(canvas.getSnapshot().nodes).toHaveLength(decision === 'accept' ? 3 : 2);
    expect(canvas.getSnapshot().edges).toHaveLength(decision === 'accept' ? 2 : 0);
    expect(messages.at(-1)).toContain(decision === 'accept' ? 'completed' : decision === 'reject' ? 'cancelled' : 'proposed');
    editor.destroy(); canvas.destroy();
  });
  it.each(['keyboard', 'pointer'] as const)('uses the same validator for %s insertion', (mode) => {
    const validator = vi.fn(() => false); const { canvas, editor, drop, messages } = setup('accept', validator);
    if (mode === 'keyboard') editor.insertBetween('a'); else drop();
    expect(validator).toHaveBeenCalled(); expect(canvas.getSnapshot().nodes).toHaveLength(2); expect(canvas.getSnapshot().edges).toHaveLength(0);
    expect(messages.at(-1)).toContain('validation rejected'); editor.destroy(); canvas.destroy();
  });

});
