// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createWorkflowCanvas, type WorkflowClipboard } from '@beehexa/graphkit';
import { bindClipboardShortcuts, createClipboardEditor } from '../../demo/clipboard-editor-logic.js';

afterEach(() => document.body.replaceChildren());
function setup(config: { decision?: 'accept' | 'reject' | 'defer'; confirm?: boolean; writeFails?: boolean; readFails?: boolean } = {}) {
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: [
    { id: 'group', label: 'Group', position: { x: 100, y: 50 }, width: 300, height: 150, group: { expanded: true }, selected: true },
    { id: 'a', label: 'A', parentId: 'group', position: { x: 20, y: 30 }, width: 50, height: 40 },
    { id: 'b', label: 'B', parentId: 'group', position: { x: 140, y: 30 }, width: 50, height: 40 },
  ], edges: [{ id: 'ab', source: 'a', target: 'b' }] });
  let text = ''; const messages: string[] = []; const confirmation = vi.fn(() => config.confirm ?? true);
  const clipboard: WorkflowClipboard = { async writeText(value) { if (config.writeFails) throw new Error('write failed'); text = value; }, async readText() { if (config.readFails) throw new Error('read failed'); return text; } };
  const editor = createClipboardEditor({ canvas, clipboard: () => clipboard, decision: () => config.decision ?? 'accept', confirmCut: confirmation, report: (message) => messages.push(message) });
  return { host, canvas, editor, clipboard, messages, confirmation };
}
describe('clipboard demo', () => {
  it('copies and pastes a group with child relationships and internal edge', async () => {
    const { canvas, editor, messages } = setup(); await editor.copy(); await editor.paste();
    const graph = canvas.getSnapshot(); expect(graph.nodes).toHaveLength(6);
    expect(graph.nodes.find((node) => node.id === 'a-copy')?.parentId).toBe('group-copy');
    expect(graph.edges.find((edge) => edge.id === 'ab-copy')).toMatchObject({ source: 'a-copy', target: 'b-copy' });
    expect(messages).toEqual(['Selection copied.', 'Selection pasted.']); canvas.destroy();
  });
  it('offsets repeated committed pastes and resets the sequence after copying again', async () => {
    const { canvas, editor } = setup();
    await editor.copy(); await editor.paste(); await editor.paste();
    expect(canvas.graphState.getNode('group-copy')?.position).toEqual({ x: 120, y: 70 });
    expect(canvas.graphState.getNode('group-copy-2')?.position).toEqual({ x: 140, y: 90 });
    await editor.copy(); await editor.paste();
    expect(canvas.graphState.getNode('group-copy-3')?.position).toEqual({ x: 120, y: 70 });
    canvas.destroy();
  });
  it('restarts offsets when external clipboard contents change and serializes concurrent pastes', async () => {
    const { canvas, editor, clipboard } = setup(); await editor.copy();
    await Promise.all([editor.paste(), editor.paste()]);
    expect(canvas.graphState.getNode('group-copy-2')?.position).toEqual({ x: 140, y: 90 });
    await clipboard.writeText((await clipboard.readText()).replace('Group', 'Other'));
    await editor.paste();
    expect(canvas.graphState.getNode('group-copy-3')?.position).toEqual({ x: 120, y: 70 });
    canvas.destroy();
  });
  it('keeps a later copy sequence when an earlier clipboard read completes', async () => {
    const { canvas, editor, clipboard } = setup(); await editor.copy();
    const read = clipboard.readText.bind(clipboard); const oldText = await read();
    let release!: (text: string) => void;
    clipboard.readText = () => new Promise(resolve => { release = resolve; });
    const pending = editor.paste(); await vi.waitFor(() => expect(release).toBeTypeOf('function'));
    await editor.copy(); release(oldText); await pending; clipboard.readText = read;
    await editor.paste();
    expect(canvas.graphState.getNode('group-copy-2')?.position).toEqual({ x: 120, y: 70 });
    canvas.destroy();
  });
  it.each(['reject', 'defer'] as const)('does not advance the offset for %s', async (decision) => {
    const config: { decision: 'accept' | 'reject' | 'defer' } = { decision };
    const { canvas, editor } = setup(config); await editor.copy(); await editor.paste();
    config.decision = 'accept'; await editor.paste();
    expect(canvas.graphState.getNode('group-copy')?.position).toEqual({ x: 120, y: 70 });
    canvas.destroy();
  });
  it('reports write and read errors and does not confirm or mutate after a failed write', async () => {
    const { canvas, editor, messages, confirmation } = setup({ writeFails: true, readFails: true }); const before = canvas.getSnapshot();
    await editor.cut(); await editor.paste(); expect(confirmation).not.toHaveBeenCalled(); expect(canvas.getSnapshot()).toEqual(before);
    expect(messages[0]).toContain('write failed'); expect(messages[1]).toContain('read failed'); canvas.destroy();
  });
  it.each(['reject', 'defer'] as const)('retains the original graph when the host selects %s', async (decision) => {
    const { canvas, editor, messages } = setup({ decision }); const before = canvas.getSnapshot(); await editor.copy(); await editor.paste(); await editor.cut();
    expect(canvas.getSnapshot()).toEqual(before); expect(messages[1]).toContain(decision === 'reject' ? 'cancelled' : 'proposed'); expect(messages[2]).toContain(decision === 'reject' ? 'cancelled' : 'proposed'); canvas.destroy();
  });
  it('does not cut when confirmation is declined', async () => {
    const { canvas, editor, messages, confirmation } = setup({ confirm: false }); const before = canvas.getSnapshot(); await editor.cut();
    expect(confirmation).toHaveBeenCalledOnce(); expect(canvas.getSnapshot()).toEqual(before); expect(messages.at(-1)).toContain('cancelled'); canvas.destroy();
  });
  it('copies a selected edge without copying its endpoints', async () => {
    const { host, canvas, editor, messages } = setup();
    host.querySelector('[data-edge-hit="ab"]')!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(canvas.getSelectedNodes()).toHaveLength(0); expect(canvas.getSelectedEdges().map((edge) => edge.id)).toEqual(['ab']);
    await editor.copy(); await editor.paste();
    expect(canvas.getSnapshot().nodes).toHaveLength(3);
    expect(canvas.graphState.getEdge('ab-copy')).toMatchObject({ source: 'a', target: 'b' }); expect(messages).toEqual(['Selection copied.', 'Selection pasted.']); canvas.destroy();
  });
  it('copies a selected node and edge together, remapping only the copied endpoint', async () => {
    const { host, canvas, editor } = setup(); host.querySelector<HTMLElement>('[data-node-id="a"]')!.click();
    host.querySelector('[data-edge-hit="ab"]')!.dispatchEvent(new MouseEvent('click', { bubbles: true, ctrlKey: true }));
    expect(canvas.getSelectedNodes().map((node) => node.id)).toEqual(['a']); expect(canvas.getSelectedEdges().map((edge) => edge.id)).toEqual(['ab']);
    await editor.copy(); await editor.paste(); expect(canvas.graphState.getEdge('ab-copy')).toMatchObject({ source: 'a-copy', target: 'b' }); canvas.destroy();
  });
  it.each(['c', 'x', 'v'])('leaves %s to an input inside an open shadow tree and a closed host marked no-keys', (key) => {
    const { host, canvas, editor, messages } = setup(); const unbind = bindClipboardShortcuts(host, editor);
    const custom = document.createElement('div'); host.append(custom); const input = document.createElement('input');
    custom.attachShadow({ mode: 'open' }).append(input);
    const event = new KeyboardEvent('keydown', { key, ctrlKey: true, bubbles: true, composed: true, cancelable: true });
    input.dispatchEvent(event); expect(event.defaultPrevented).toBe(false);
    const closedHost = document.createElement('div'); closedHost.setAttribute('data-workflow-no-keys', ''); host.append(closedHost);
    const inner = document.createElement('textarea'); closedHost.attachShadow({ mode: 'closed' }).append(inner);
    const closedEvent = new KeyboardEvent('keydown', { key, metaKey: true, bubbles: true, composed: true, cancelable: true });
    inner.dispatchEvent(closedEvent); expect(closedEvent.defaultPrevented).toBe(false); expect(messages).toEqual([]);
    unbind(); canvas.destroy();
  });
  it.each(['light', 'open'] as const)('leaves clipboard keys from a nested canvas in %s DOM to its owner and host listeners', (mode) => {
    const { host, canvas, editor, messages } = setup(); const unbind = bindClipboardShortcuts(host, editor);
    const outer = host.querySelector<HTMLElement>('.graphkit-canvas')!;
    const wrapper = document.createElement('div'); outer.append(wrapper);
    const mount = mode === 'open' ? wrapper.attachShadow({ mode: 'open' }) : wrapper;
    const nested = document.createElement('div'); nested.className = 'graphkit-canvas'; nested.tabIndex = 0; mount.append(nested);
    const hostListener = vi.fn(); host.addEventListener('keydown', hostListener);
    const event = new KeyboardEvent('keydown', { key: 'c', ctrlKey: true, bubbles: true, composed: true, cancelable: true });
    nested.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(false); expect(hostListener).toHaveBeenCalledOnce(); expect(messages).toEqual([]);
    unbind(); canvas.destroy();
  });
  it('runs only the nested canvas clipboard handler when both canvases provide one', () => {
    const { host, canvas, editor, messages } = setup(); const unbind = bindClipboardShortcuts(host, editor);
    const wrapper = document.createElement('div'); host.querySelector('.graphkit-canvas')!.append(wrapper);
    const nested = document.createElement('div'); nested.className = 'graphkit-canvas'; wrapper.append(nested);
    const innerCopy = vi.fn(async () => {}); const stopInner = bindClipboardShortcuts(wrapper, { copy: innerCopy, cut: vi.fn(async () => {}), paste: vi.fn(async () => {}) });
    const event = new KeyboardEvent('keydown', { key: 'c', ctrlKey: true, bubbles: true, composed: true, cancelable: true }); nested.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true); expect(innerCopy).toHaveBeenCalledOnce(); expect(messages).toEqual([]);
    stopInner(); unbind(); canvas.destroy();
  });
  it('supports scoped keyboard alternatives without intercepting text inputs', async () => {
    const { host, canvas, editor, messages } = setup(); const unbind = bindClipboardShortcuts(host, editor);
    const node = host.querySelector<HTMLElement>('[data-node-id="group"]')!;
    node.dispatchEvent(new KeyboardEvent('keydown', { key: 'c', ctrlKey: true, bubbles: true })); await vi.waitFor(() => expect(messages).toContain('Selection copied.'));
    node.dispatchEvent(new KeyboardEvent('keydown', { key: 'v', metaKey: true, bubbles: true })); await vi.waitFor(() => expect(messages).toContain('Selection pasted.'));
    const input = document.createElement('input'); host.append(input); const event = new KeyboardEvent('keydown', { key: 'c', ctrlKey: true, bubbles: true, cancelable: true }); input.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(false); unbind(); canvas.destroy();
  });
});
