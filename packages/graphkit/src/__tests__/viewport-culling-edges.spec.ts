// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { createWorkflowCulledEdges } from '../viewport-culling-edges.js';
afterEach(() => document.body.replaceChildren());
it('preserves layer order and restores all parts on focus', () => {
  const ns = 'http://www.w3.org/2000/svg'; const svg = document.createElementNS(ns, 'svg'); const layer = document.createElementNS(ns, 'g'); const other = document.createElementNS(ns, 'g');
  const before = document.createElementNS(ns, 'path'); const path = document.createElementNS(ns, 'path'); const after = document.createElementNS(ns, 'path'); const hit = document.createElementNS(ns, 'path');
  hit.setAttribute('tabindex', '0'); hit.setAttribute('aria-label', 'Edge A'); layer.append(before, path, after); other.append(hit); svg.append(layer, other); document.body.append(svg);
  const edges = createWorkflowCulledEdges(document); expect(edges.suspend('a', [{name:'path',element:path}, {name:'hit',element:hit}])).toBe(true);
  expect(layer.children[0]).toBe(before); expect(layer.children[2]).toBe(after); const proxy = other.firstElementChild as SVGElement; expect(proxy.getAttribute('aria-label')).toBe('Edge A');
  proxy.dispatchEvent(new FocusEvent('focus')); expect(layer.children[1]).toBe(path); expect(other.firstElementChild).toBe(hit); expect(edges.ids()).toEqual([]); edges.destroy();
});
it('keeps a focused part mounted and restores all detached parts on destroy', () => {
  const ns = 'http://www.w3.org/2000/svg'; const svg = document.createElementNS(ns, 'svg'); const first = document.createElementNS(ns, 'path'); const second = document.createElementNS(ns, 'path'); first.setAttribute('tabindex', '0'); svg.append(first, second); document.body.append(svg); first.focus();
  const edges = createWorkflowCulledEdges(document); expect(edges.suspend('a', [{name:'hit',element:first}])).toBe(false); expect(edges.suspend('b', [{name:'path',element:second}])).toBe(true); edges.destroy(); expect(second.isConnected).toBe(true);
});
it.each(['open', 'closed'] as const)('does not detach a focused edge in a %s shadow root', mode => {
  const host = document.createElement('div'); document.body.append(host); const shadow = host.attachShadow({ mode }); const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); const hit = document.createElementNS('http://www.w3.org/2000/svg', 'path'); hit.setAttribute('tabindex', '0'); svg.append(hit); shadow.append(svg); hit.focus();
  expect(shadow.activeElement).toBe(hit); expect(document.activeElement).toBe(host); const edges = createWorkflowCulledEdges(document); expect(edges.suspend('a', [{ name: 'hit', element: hit }])).toBe(false); expect(hit.isConnected).toBe(true); edges.destroy();
});

it('atomically restores SVG edge parts when a custom renderer declines suspension', () => {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); const path = document.createElementNS('http://www.w3.org/2000/svg', 'path'); const custom = document.createElementNS('http://www.w3.org/2000/svg', 'g'); svg.append(path, custom); document.body.append(svg)
  const items = createWorkflowCulledEdges(document)
  expect(items.suspend('e', [{ name: 'path', element: path }, { name: 'custom', element: custom, custom: { revision: () => 1, prepare: () => null } }])).toBe(false)
  expect(Array.from(svg.children)).toEqual([path, custom]); expect(items.has('e')).toBe(false); items.destroy()
})

it('restores every SVG edge part when a custom proxy receives focus and cleans its export snapshot', () => {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); const path = document.createElementNS('http://www.w3.org/2000/svg', 'path'); const custom = document.createElementNS('http://www.w3.org/2000/svg', 'g'); custom.setAttribute('tabindex', '0'); svg.append(path, custom); document.body.append(svg)
  const proxy = document.createElementNS('http://www.w3.org/2000/svg', 'g'); proxy.setAttribute('tabindex', '0'); const resume = vi.fn(); const dispose = vi.fn()
  const items = createWorkflowCulledEdges(document)
  expect(items.suspend('e', [{ name: 'path', element: path }, { name: 'custom', element: custom, custom: { revision: () => 1, prepare(_element, restore) { proxy.addEventListener('focus', () => restore(custom)); return { proxy, suspended() {}, resume, abort() {} } }, snapshotForExport: () => ({ element: custom.cloneNode(true) as SVGElement, dispose }) } }])).toBe(true)
  const captured = items.captureClones(); expect(captured.items[0]?.parts.map(part => part.name)).toEqual(['path', 'custom']); captured.dispose(); expect(dispose).toHaveBeenCalledOnce()
  proxy.focus(); expect(Array.from(svg.children)).toEqual([path, custom]); expect(document.activeElement).toBe(custom); expect(resume).toHaveBeenCalledOnce(); expect(items.has('e')).toBe(false); items.destroy()
})

it('restores the complete edge when the custom suspended callback reentrantly requests it', () => {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); const path = document.createElementNS('http://www.w3.org/2000/svg', 'path'); const custom = document.createElementNS('http://www.w3.org/2000/svg', 'g'); svg.append(path, custom); document.body.append(svg)
  const proxy = document.createElementNS('http://www.w3.org/2000/svg', 'g'); const resume = vi.fn(); const abort = vi.fn(); const items = createWorkflowCulledEdges(document)
  expect(items.suspend('e', [{ name: 'path', element: path }, { name: 'custom', element: custom, custom: { revision: () => 1, prepare(_element, restore) { return { proxy, suspended() { restore() }, resume, abort } } } }])).toBe(false)
  expect(Array.from(svg.children)).toEqual([path, custom]); expect(items.has('e')).toBe(false); expect(resume).toHaveBeenCalledOnce(); expect(abort).not.toHaveBeenCalled(); items.destroy()
})

it('does not orphan an SVG renderer when prepare reentrantly requests edge restoration', () => {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); const path = document.createElementNS('http://www.w3.org/2000/svg', 'path'); const custom = document.createElementNS('http://www.w3.org/2000/svg', 'g'); svg.append(path, custom); document.body.append(svg)
  const abort = vi.fn(); const items = createWorkflowCulledEdges(document)
  const suspended = items.suspend('e', [{ name: 'path', element: path }, { name: 'custom', element: custom, custom: { revision: () => 1, prepare(_element, restore) { expect(restore()).toBe(true); return { proxy: document.createElementNS('http://www.w3.org/2000/svg', 'g'), suspended() {}, resume() {}, abort } } } }])
  expect(suspended).toBe(false); expect(Array.from(svg.children)).toEqual([path, custom]); expect(items.has('e')).toBe(false); expect(abort).toHaveBeenCalledOnce(); items.destroy()
})

it.each(['move', 'remove'] as const)('restores a %sd builtin placeholder into its original SVG layer', action => {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); const layer = document.createElementNS('http://www.w3.org/2000/svg', 'g'); const other = document.createElementNS('http://www.w3.org/2000/svg', 'g'); const path = document.createElementNS('http://www.w3.org/2000/svg', 'path'); const sibling = document.createElementNS('http://www.w3.org/2000/svg', 'path'); layer.append(path, sibling); svg.append(layer, other); document.body.append(svg)
  const items = createWorkflowCulledEdges(document); expect(items.suspend('e', [{ name: 'path', element: path }])).toBe(true)
  const proxy = svg.querySelector('[data-workflow-culling-edge-proxy="e"]')!; if (action === 'move') other.append(proxy); else proxy.remove()
  expect(items.ensureMounted('e')).toBe(true); expect(Array.from(layer.children)).toEqual([path, sibling]); expect(other.children).toHaveLength(0); items.destroy()
})

it('restores focus to HTML inside a custom SVG foreignObject', () => {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); const custom = document.createElementNS('http://www.w3.org/2000/svg', 'g'); const foreign = document.createElementNS('http://www.w3.org/2000/svg', 'foreignObject'); const button = document.createElement('button'); foreign.append(button); custom.append(foreign); svg.append(custom); document.body.append(svg)
  const proxy = document.createElementNS('http://www.w3.org/2000/svg', 'g'); proxy.setAttribute('tabindex', '0'); const items = createWorkflowCulledEdges(document)
  expect(items.suspend('e', [{ name: 'custom', element: custom, custom: { revision: () => 1, prepare(_element, restore) { proxy.addEventListener('focus', () => restore(button)); return { proxy, suspended() {}, resume() {}, abort() {} } } } }])).toBe(true)
  proxy.focus(); expect(document.activeElement).toBe(button); expect(custom.isConnected).toBe(true); items.destroy()
})

it.each(['open', 'closed'] as const)('restores focus through a %s shadow root inside a custom SVG edge', mode => {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); const custom = document.createElementNS('http://www.w3.org/2000/svg', 'g'); const foreign = document.createElementNS('http://www.w3.org/2000/svg', 'foreignObject'); const shell = document.createElement('div'); const shadow = shell.attachShadow({ mode }); const button = document.createElement('button'); shadow.append(button); foreign.append(shell); custom.append(foreign); svg.append(custom); document.body.append(svg)
  const proxy = document.createElementNS('http://www.w3.org/2000/svg', 'g'); proxy.setAttribute('tabindex', '0'); const items = createWorkflowCulledEdges(document)
  expect(items.suspend('e', [{ name: 'custom', element: custom, custom: { revision: () => 1, prepare(_element, restore) { proxy.addEventListener('focus', () => restore(button)); return { proxy, suspended() {}, resume() {}, abort() {} } } } }])).toBe(true)
  proxy.focus(); expect(shadow.activeElement).toBe(button); expect(document.activeElement).toBe(shell); items.destroy()
})
