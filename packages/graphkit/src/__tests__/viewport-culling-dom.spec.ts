// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { createWorkflowCulledElements } from '../viewport-culling-dom.js';
afterEach(() => { document.body.replaceChildren(); });
it('keeps an accessible placeholder and remounts the original element on focus', () => {
  const host = document.createElement('div'); const node = document.createElement('div'); node.tabIndex = 0; node.setAttribute('role', 'option'); node.setAttribute('aria-label', 'Step A'); node.dataset.nodeId = 'a'; host.append(node); document.body.append(host);
  const suspend = vi.fn(); const mount = vi.fn(); const items = createWorkflowCulledElements(document, { onSuspend: suspend, onMount: mount });
  expect(items.suspend('a', node)).toBe(true); const proxy = host.querySelector<HTMLElement>('[data-workflow-culling-proxy]')!;
  expect(proxy.getAttribute('aria-label')).toBe('Step A'); expect(node.isConnected).toBe(false); expect(items.clones()[0]!.element).not.toBe(node);
  proxy.focus(); expect(node.isConnected).toBe(true); expect(document.activeElement).toBe(node); expect(suspend).toHaveBeenCalledWith(node); expect(mount).toHaveBeenCalledWith(node); items.destroy();
});
it('does not detach a focused node and restores remaining nodes on destroy', () => {
  const host = document.createElement('div'); const a = document.createElement('button'); const b = document.createElement('button'); host.append(a, b); document.body.append(host);
  const items = createWorkflowCulledElements(document); a.focus(); expect(items.suspend('a', a)).toBe(false); expect(items.suspend('b', b)).toBe(true); items.destroy(); expect(b.isConnected).toBe(true);
});
it('preserves builtin handle keyboard stops and remounts the original handle on focus', () => {
  const host = document.createElement('div'); const node = document.createElement('div'); node.tabIndex = 0; node.setAttribute('aria-label', 'Step');
  const handle = document.createElement('div'); handle.dataset.handleId = 'out'; handle.dataset.handleKind = 'source'; handle.tabIndex = 0; handle.setAttribute('role', 'button'); handle.setAttribute('aria-label', 'source handle out'); node.append(handle); host.append(node); document.body.append(host);
  const items = createWorkflowCulledElements(document); expect(items.suspend('a', node)).toBe(true);
  const proxy = host.querySelector<HTMLElement>('[data-workflow-culling-handle-proxy]')!; expect(proxy.tabIndex).toBe(0); expect(proxy.getAttribute('aria-label')).toBe('source handle out');
  proxy.focus(); expect(document.activeElement).toBe(handle); expect(node.isConnected).toBe(true); items.destroy();
});
it.each(['open', 'closed'] as const)('does not detach a focused handle in a %s shadow root', mode => {
  const host = document.createElement('div'); document.body.append(host); const shadow = host.attachShadow({ mode }); const node = document.createElement('div'); const handle = document.createElement('button'); node.append(handle); shadow.append(node); handle.focus();
  expect(shadow.activeElement).toBe(handle); expect(document.activeElement).toBe(host); const items = createWorkflowCulledElements(document); expect(items.suspend('a', node)).toBe(false); expect(node.isConnected).toBe(true); items.destroy();
});

it('keeps a built-in card semantic subtree while staging the original card for export', () => {
  const host = document.createElement('div'); const node = document.createElement('div'); node.tabIndex = 0; node.setAttribute('role', 'option'); node.setAttribute('aria-label', 'Step');
  node.innerHTML = '<div data-builtin-node-card><div data-workflow-node-card role="group" aria-label="Step. Store"><span>Step</span><img src="/store.png" alt="Store"></div></div>'; host.append(node); document.body.append(host);
  const items = createWorkflowCulledElements(document); expect(items.suspend('a', node, { preserveCardSemantics: true })).toBe(true);
  const proxy = host.querySelector<HTMLElement>('[data-workflow-culling-proxy]')!;
  expect(proxy.querySelector('[role="group"]')?.getAttribute('aria-label')).toBe('Step. Store'); expect(proxy.querySelector('[role="img"]')?.getAttribute('aria-label')).toBe('Store'); expect(proxy.querySelector('img')).toBeNull();
  expect(items.clones()[0]!.element.querySelector('img')?.getAttribute('src')).toBe('/store.png'); proxy.focus(); expect(document.activeElement).toBe(node); items.destroy();
});

it('keeps a card connected when its semantic subtree cannot be safely represented', () => {
  const node = document.createElement('div'); node.innerHTML = '<div data-builtin-node-card><div data-workflow-node-card><button>Action</button></div></div>'; document.body.append(node);
  const onSuspend = vi.fn(); const items = createWorkflowCulledElements(document, { onSuspend });
  expect(items.suspend('a', node, { preserveCardSemantics: true })).toBe(false); expect(node.isConnected).toBe(true); expect(onSuspend).not.toHaveBeenCalled(); items.destroy();
});

it('keeps custom lease in the same culling manager and disposes exported snapshots', () => {
  const host = document.createElement('div'); const node = document.createElement('div'); node.dataset.nodeId = 'custom'; const input = document.createElement('input'); node.append(input); host.append(node); document.body.append(host);
  const onSuspend = vi.fn(); const onMount = vi.fn(); const onResume = vi.fn(); const dispose = vi.fn(); const items = createWorkflowCulledElements(document, { onSuspend, onMount });
  expect(items.suspend('custom', node, { custom: { revision: () => 1, snapshotForExport: () => ({ element: node.cloneNode(true) as HTMLElement, dispose }), prepare(_element, restore) {
    const proxy = document.createElement('button'); proxy.setAttribute('aria-label', 'Custom node'); proxy.addEventListener('focus', () => restore(input));
    return { proxy, suspended() {}, resume: onResume, abort() {} };
  } } })).toBe(true);
  const proxy = host.querySelector<HTMLElement>('[data-workflow-culling-proxy="custom"]')!; expect(proxy.getAttribute('aria-label')).toBe('Custom node');
  const captured = items.captureClones(); expect(captured.items[0]?.element.dataset.nodeId).toBe('custom'); captured.dispose(); captured.dispose(); expect(dispose).toHaveBeenCalledOnce();
  proxy.focus(); expect(document.activeElement).toBe(input); expect(node.isConnected).toBe(true); expect(items.has('custom')).toBe(false); expect(onSuspend).toHaveBeenCalledOnce(); expect(onMount).toHaveBeenCalledOnce(); expect(onResume).toHaveBeenCalledOnce(); items.destroy();
});

it('handles remount requested from custom suspended callback without stale ownership', () => {
  const node = document.createElement('div'); node.dataset.nodeId = 'custom'; document.body.append(node); const onMount = vi.fn(); const items = createWorkflowCulledElements(document, { onMount });
  expect(items.suspend('custom', node, { custom: { revision: () => 1, prepare(_element, restore) {
    return { proxy: document.createElement('div'), suspended() { restore(); }, resume() {}, abort() {} };
  } } })).toBe(false);
  expect(node.isConnected).toBe(true); expect(items.has('custom')).toBe(false); expect(onMount).toHaveBeenCalledOnce(); items.destroy();
});

it('cleans earlier custom snapshots if a later serializer fails', () => {
  const items = createWorkflowCulledElements(document); const disposed = vi.fn();
  const first = document.createElement('div'); first.dataset.nodeId = 'a'; const second = document.createElement('div'); second.dataset.nodeId = 'b'; document.body.append(first, second);
  const capability = (node: HTMLElement, fail: boolean) => ({ revision: () => 1, snapshotForExport() { if (fail) throw new Error('cannot serialize'); return { element: node.cloneNode(true) as HTMLElement, dispose: disposed }; }, prepare() { return { proxy: document.createElement('div'), suspended() {}, resume() {}, abort() {} }; } });
  expect(items.suspend('a', first, { custom: capability(first, false) })).toBe(true); expect(items.suspend('b', second, { custom: capability(second, true) })).toBe(true);
  expect(() => items.captureClones()).toThrow('cannot serialize'); expect(disposed).toHaveBeenCalledOnce(); items.destroy(); expect(first.isConnected).toBe(true); expect(second.isConnected).toBe(true);
});

it('rejects and disposes a batch when a later serializer changes an earlier renderer', () => {
  const items = createWorkflowCulledElements(document); let firstRevision = 1; const disposeFirst = vi.fn(); const disposeSecond = vi.fn();
  const first = document.createElement('div'); first.dataset.nodeId = 'a'; const second = document.createElement('div'); second.dataset.nodeId = 'b'; document.body.append(first, second);
  const prepare = () => ({ proxy: document.createElement('div'), suspended() {}, resume() {}, abort() {} });
  expect(items.suspend('a', first, { custom: { revision: () => firstRevision, prepare, snapshotForExport: () => ({ element: first.cloneNode(true) as HTMLElement, dispose: disposeFirst }) } })).toBe(true);
  expect(items.suspend('b', second, { custom: { revision: () => 1, prepare, snapshotForExport: () => { firstRevision++; return { element: second.cloneNode(true) as HTMLElement, dispose: disposeSecond }; } } })).toBe(true);
  expect(() => items.captureClones()).toThrow(/renderer 'a' changed/); expect(disposeFirst).toHaveBeenCalledOnce(); expect(disposeSecond).toHaveBeenCalledOnce();
  items.destroy(); expect(first.isConnected).toBe(true); expect(second.isConnected).toBe(true);
});
