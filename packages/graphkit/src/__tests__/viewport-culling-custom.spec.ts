// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import { createWorkflowCustomCullingLease, type WorkflowCustomCullingLease } from '../viewport-culling-custom.js'

afterEach(() => { document.body.replaceChildren() })
function fixture() {
  const host = document.createElement('div'); const node = document.createElement('div'); node.tabIndex = -1
  const input = document.createElement('input'); node.append(input); host.append(node); document.body.append(host)
  const proxy = document.createElement('div'); proxy.setAttribute('role', 'group'); proxy.setAttribute('aria-label', 'Custom node')
  const suspended = vi.fn(); const resume = vi.fn(); const abort = vi.fn(); const dispose = vi.fn()
  const lease: WorkflowCustomCullingLease = { proxy, suspended, resume, abort }
  let revision = 1
  const capability = { revision: () => revision, prepare: () => lease, snapshotForExport: () => ({ element: node.cloneNode(true) as HTMLElement, dispose }) }
  const manager = createWorkflowCustomCullingLease(node, capability)
  return { host, node, input, proxy, lease, capability, suspended, resume, abort, dispose, manager, changeRevision() { revision++ } }
}

it('keeps renderer identity and host proxy, with explicit focus restore and disposable export', () => {
  const f = fixture(); expect(f.manager.suspend()).toBe(true); expect(f.proxy.isConnected).toBe(true); expect(f.node.isConnected).toBe(false)
  const exported = f.manager.snapshotForExport(); expect(exported.element).not.toBe(f.node); exported.dispose(); exported.dispose(); expect(f.dispose).toHaveBeenCalledOnce()
  expect(f.manager.restore(f.input)).toBe(true); expect(document.activeElement).toBe(f.input); expect(f.host.firstChild).toBe(f.node); expect(f.resume).toHaveBeenCalledOnce(); expect(f.abort).not.toHaveBeenCalled(); f.manager.destroy()
})

it('rejects a revision change during prepare and aborts without disconnecting', () => {
  const f = fixture(); const lease = createWorkflowCustomCullingLease(f.node, { revision: () => f.lease.proxy.dataset.revision ?? '', prepare() { f.lease.proxy.dataset.revision = 'changed'; return f.lease } })
  expect(lease.suspend()).toBe(false); expect(f.node.isConnected).toBe(true); expect(f.abort).toHaveBeenCalledOnce(); lease.destroy()
})

it('rolls back to the original parent when a suspension callback removes the proxy and throws', () => {
  const f = fixture(); f.suspended.mockImplementation(() => { f.proxy.remove(); throw new Error('renderer failure') })
  expect(() => f.manager.suspend()).toThrow('renderer failure'); expect(f.host.firstChild).toBe(f.node); expect(f.abort).toHaveBeenCalledOnce(); f.manager.destroy()
})

it('handles synchronous restore from the host suspension callback without double cleanup', () => {
  const f = fixture(); f.suspended.mockImplementation(() => { expect(f.manager.restore()).toBe(true) })
  expect(f.manager.suspend()).toBe(false); expect(f.node.isConnected).toBe(true); expect(f.resume).toHaveBeenCalledOnce(); expect(f.abort).not.toHaveBeenCalled(); f.manager.destroy()
})

it('disposes a stale export snapshot when the host revision changes during capture', () => {
  const f = fixture(); f.capability.snapshotForExport = () => { f.changeRevision(); return { element: f.node.cloneNode(true) as HTMLElement, dispose: f.dispose } }
  expect(f.manager.suspend()).toBe(true); expect(() => f.manager.snapshotForExport()).toThrow(/changed/); expect(f.dispose).toHaveBeenCalledOnce(); f.manager.destroy()
})

it('rolls back if revision inspection throws after the element was detached', () => {
  const f = fixture(); let calls = 0
  const manager = createWorkflowCustomCullingLease(f.node, { revision() { if (++calls === 3) throw new Error('revision failed'); return 1 }, prepare: () => f.lease })
  expect(() => manager.suspend()).toThrow('revision failed'); expect(f.node.isConnected).toBe(true); expect(f.abort).toHaveBeenCalledOnce(); manager.destroy()
})

it('rolls back if a custom element disposes the manager synchronously on disconnect', () => {
  const tag = 'wf-culling-disconnect-test'; let onDisconnect = () => {}
  if (!customElements.get(tag)) customElements.define(tag, class extends HTMLElement { disconnectedCallback() { onDisconnect() } })
  const host = document.createElement('div'); const node = document.createElement(tag); host.append(node); document.body.append(host)
  const abort = vi.fn(); const manager = createWorkflowCustomCullingLease(node, { revision: () => 1, prepare: () => ({ proxy: document.createElement('div'), suspended() {}, resume() {}, abort }) })
  onDisconnect = () => manager.destroy(); expect(manager.suspend()).toBe(false); expect(node.isConnected).toBe(true); expect(abort).toHaveBeenCalledOnce(); onDisconnect = () => {}
})

it('disposes an export snapshot if revision inspection reentrantly restores the renderer', () => {
  const f = fixture(); let exporting = false; let calls = 0
  const manager = createWorkflowCustomCullingLease(f.node, { revision() { if (exporting && ++calls === 2) manager.restore(); return 1 }, prepare: () => f.lease, snapshotForExport: f.capability.snapshotForExport })
  expect(manager.suspend()).toBe(true); exporting = true
  expect(() => manager.snapshotForExport()).toThrow(/changed/); expect(f.dispose).toHaveBeenCalledOnce(); expect(f.node.isConnected).toBe(true); manager.destroy()
})

it.each(['open', 'closed'] as const)('restores host-provided focus inside a %s shadow subtree', mode => {
  const f = fixture(); const shell = document.createElement('div'); const shadow = shell.attachShadow({ mode }); const input = document.createElement('input'); shadow.append(input); f.node.append(shell)
  expect(f.manager.suspend()).toBe(true); expect(f.manager.restore(input)).toBe(true)
  expect(shadow.activeElement).toBe(input); expect(document.activeElement).toBe(shell); f.manager.destroy()
})


it.each(['remove', 'move'] as const)('restores the original node when the host %ss its proxy during suspension', action => {
  const f = fixture(); const sibling = document.createElement('div'); f.host.append(sibling)
  const other = document.createElement('div'); document.body.append(other)
  f.suspended.mockImplementation(() => { if (action === 'remove') f.proxy.remove(); else other.append(f.proxy) })
  expect(f.manager.suspend()).toBe(false)
  expect(Array.from(f.host.childNodes)).toEqual([f.node, sibling])
  expect(f.proxy.isConnected).toBe(false); expect(f.resume).toHaveBeenCalledOnce(); expect(f.abort).not.toHaveBeenCalled()
  expect(f.manager.isSuspended()).toBe(false); f.manager.destroy()
})

it('preserves an SVG renderer identity, layer order, focus and its export snapshot', () => {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); const before = document.createElementNS('http://www.w3.org/2000/svg', 'g'); const node = document.createElementNS('http://www.w3.org/2000/svg', 'g'); const after = document.createElementNS('http://www.w3.org/2000/svg', 'g'); node.setAttribute('tabindex', '0'); svg.append(before, node, after); document.body.append(svg)
  const proxy = document.createElementNS('http://www.w3.org/2000/svg', 'g'); const dispose = vi.fn(); const resume = vi.fn()
  const manager = createWorkflowCustomCullingLease(node, { revision: () => 1, prepare: () => ({ proxy, suspended() {}, resume, abort() {} }), snapshotForExport: () => ({ element: node.cloneNode(true) as SVGElement, dispose }) })
  expect(manager.suspend()).toBe(true); expect(Array.from(svg.children)).toEqual([before, proxy, after]); const captured = manager.snapshotForExport(); expect(captured.element.namespaceURI).toBe(svg.namespaceURI); captured.dispose()
  expect(manager.restore(node)).toBe(true); expect(Array.from(svg.children)).toEqual([before, node, after]); expect(document.activeElement).toBe(node); expect(resume).toHaveBeenCalledOnce(); expect(dispose).toHaveBeenCalledOnce(); manager.destroy()
})
