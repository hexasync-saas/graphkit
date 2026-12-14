// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { createWorkflowCanvas } from '../canvas.js';
const canvases: ReturnType<typeof createWorkflowCanvas>[] = []; const hosts: HTMLElement[] = [];
afterEach(() => { for (const canvas of canvases.splice(0)) canvas.destroy(); for (const host of hosts.splice(0)) host.remove(); });
function mount(controlled = false) {
  const host = document.createElement('div'); document.body.append(host); hosts.push(host);
  const canvas = createWorkflowCanvas(host, { nodes: [ { id: 'a', label: 'A', position: { x: 0, y: 0 }, width: 100, height: 60, selected: true }, { id: 'b', label: 'B', position: { x: 300, y: 100 }, width: 100, height: 60 } ], edges: [] }, { jumps: false, controlled: { nodes: controlled } }); canvases.push(canvas); return { host, canvas };
}
const box = (host: HTMLElement) => host.querySelector<HTMLElement>('[data-workflow-control-key="node-toolbar"]')!;
const make = (dispose = vi.fn(), update = vi.fn()) => (container: HTMLElement, nodes: readonly Readonly<{label: string}>[]) => { const button = document.createElement('button'); button.textContent = nodes.map(node => node.label).join(','); container.append(button); return { update(next: typeof nodes) { button.textContent = next.map(node => node.label).join(','); update(next); }, dispose }; };

it('tracks committed position, selection, zoom, stacking, dynamic IDs and focus cleanup', async () => {
  const { host, canvas } = mount(); const dispose = vi.fn(); const binding = canvas.bindNodeToolbar('a', make(dispose)); const wrapper = box(host);
  expect(wrapper.hidden).toBe(false); expect(wrapper.style.left).toBe('50px'); expect(wrapper.style.top).toBe('-10px');
  canvas.graphState.updateNode('a', { position: { x: 40, y: 30 }, label: 'Changed' }); await vi.waitFor(() => expect(wrapper.style.left).toBe('90px')); expect(wrapper.textContent).toBe('Changed');
  canvas.setViewport({ x: 0, y: 0, zoom: 2 }); await vi.waitFor(() => expect(wrapper.querySelector('button')!.parentElement!.style.transform).toContain('scale(0.5)')); expect(wrapper.style.top).toBe('25px');
  canvas.graphState.updateNode('b', { selected: true }); await vi.waitFor(() => expect(wrapper.hidden).toBe(true));
  binding.setOptions({ visible: true, position: 'right', align: 'end' }); expect(wrapper.hidden).toBe(false); expect(wrapper.style.left).toBe('145px'); expect(wrapper.style.top).toBe('90px');
  binding.setNodeIds(['a', 'b']); expect(wrapper.textContent).toBe('Changed,B'); expect(wrapper.style.left).toBe('405px'); expect(wrapper.style.top).toBe('160px');
  wrapper.querySelector('button')!.focus(); binding.setNodeIds([]); expect(wrapper.hidden).toBe(true); expect(document.activeElement).not.toBe(wrapper.querySelector('button'));
  binding.destroy(); expect(dispose).toHaveBeenCalledOnce(); expect(host.contains(wrapper)).toBe(false);
});

it('uses committed controlled state, isolates instances and survives reentrant renderer updates', async () => {
  const first = mount(true), second = mount(); const dispose = vi.fn(); let updated = false;
  const binding = first.canvas.bindNodeToolbar('a', (container, nodes) => { container.textContent = nodes[0]?.label ?? ''; return { update(next) { container.textContent = next[0]?.label ?? ''; if (!updated) { updated = true; first.canvas.graphState.updateNode('b', { label: 'proposed' }); } }, dispose }; });
  const other = second.canvas.bindNodeToolbar('a', make()); first.canvas.graphState.updateNode('a', { label: 'Proposed', selected: false }); await Promise.resolve(); expect(box(first.host).textContent).toBe('A'); expect(box(first.host).hidden).toBe(false);
  const snapshot = first.canvas.getSnapshot(); first.canvas.setGraph({ ...snapshot, nodes: snapshot.nodes.map(node => node.id === 'a' ? { ...node, label: 'Accepted', selected: false } : node) }); await vi.waitFor(() => expect(box(first.host).textContent).toBe('Accepted')); expect(box(first.host).hidden).toBe(true); expect(box(second.host).textContent).toBe('A');
  first.canvas.destroy(); binding.destroy(); expect(dispose).toHaveBeenCalledOnce(); other.destroy();
});

it('shares subscriptions, avoids updates for unrelated graph changes and resumes missing IDs', async () => {
  const { host, canvas } = mount(); const on = vi.spyOn(canvas, 'on'), geometry = vi.spyOn(canvas, 'onNodeGeometryChange'); const updateA = vi.fn(), updateB = vi.fn();
  const first = canvas.bindNodeToolbar('a', make(vi.fn(), updateA)); const second = canvas.bindNodeToolbar('missing', make(vi.fn(), updateB), { visible: true });
  expect(geometry).toHaveBeenCalledTimes(1); expect(on.mock.calls.filter(([type]) => String(type) === 'change')).toHaveLength(1); expect(host.querySelectorAll('[data-workflow-control-key="node-toolbar"]')[1]!.hasAttribute('hidden')).toBe(true);
  canvas.graphState.updateNode('b', { label: 'Unrelated' }); await Promise.resolve(); expect(updateA).not.toHaveBeenCalled();
  canvas.graphState.addNode({ id: 'missing', label: 'New', position: { x: 7, y: 9 } }); await vi.waitFor(() => expect(updateB).toHaveBeenCalled()); expect(host.querySelectorAll('[data-workflow-control-key="node-toolbar"]')[1]!.hasAttribute('hidden')).toBe(false);
  first.destroy(); second.destroy(); const fresh = canvas.bindNodeToolbar('a', make()); expect(geometry).toHaveBeenCalledTimes(2); fresh.destroy();
});

it('cleans a queued refresh when the canvas is destroyed before the microtask', async () => {
  const { canvas } = mount(); const dispose = vi.fn(); const binding = canvas.bindNodeToolbar([], make(dispose));
  canvas.graphState.updateNode('a', { label: 'changed' }); canvas.destroy(); await Promise.resolve(); binding.destroy(); expect(dispose).toHaveBeenCalledOnce();
});

it('updates other toolbars when one renderer throws, then reports the original error', () => {
  const { canvas } = mount(); const failure = new Error('toolbar update failed'); const changed = vi.fn();
  const failing = canvas.bindNodeToolbar('a', (_container, _nodes) => ({ update() { throw failure; }, dispose() {} }));
  const independent = canvas.bindNodeToolbar('b', make(vi.fn(), changed), { visible: true });
  const tasks: VoidFunction[] = []; const queued = vi.spyOn(globalThis, 'queueMicrotask').mockImplementation(callback => { tasks.push(callback); });
  canvas.graphState.updateNode('a', { label: 'A changed' }); canvas.graphState.updateNode('b', { label: 'B changed' });
  const errors: unknown[] = []; while (tasks.length) { try { tasks.shift()!(); } catch (error) { errors.push(error); } }
  expect(changed).toHaveBeenCalled(); expect(errors).toContain(failure); queued.mockRestore(); failing.destroy(); independent.destroy();
});
