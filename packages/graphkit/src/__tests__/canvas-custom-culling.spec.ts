// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import { createWorkflowCanvas, type WorkflowCanvasCullingCapability } from '../canvas.js'
import { createWorkflowRendererRegistry, type WorkflowRendererRegistry } from '../renderer-registry.js'
import type { WorkflowCanvasRendererContext } from '../canvas.js'
import { PngCanvasCapacityError } from '../export-png.js'

afterEach(() => { vi.restoreAllMocks(); document.body.replaceChildren() })
function setup() {
  const frames = new Map<number, FrameRequestCallback>(); let next = 0
  vi.spyOn(window, 'requestAnimationFrame').mockImplementation(callback => { frames.set(++next, callback); return next })
  vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(id => { frames.delete(id) })
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(function(this: HTMLElement) { return Number.parseFloat(this.style.width) || 0 })
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function(this: HTMLElement) { return Number.parseFloat(this.style.height) || 0 })
  const registry: WorkflowRendererRegistry<WorkflowCanvasRendererContext> = createWorkflowRendererRegistry(() => {})
  registry.register('node', 'custom', container => {
    const shadow = (container as HTMLElement).attachShadow({ mode: 'open' }); const content = document.createElement('span'); content.textContent = 'Shadow content'; shadow.append(content)
    return { update() {}, dispose() {} }
  })
  const host = document.createElement('div'); document.body.append(host)
  const flush = () => { const values = [...frames.values()]; frames.clear(); for (const frame of values) frame(performance.now()) }
  return { registry, host, flush }
}

it('suspends a host-certified custom renderer and restores the original on proxy focus', () => {
  const f = setup(); const suspended = vi.fn(); const resumed = vi.fn(); const disposed = vi.fn()
  const capability: WorkflowCanvasCullingCapability = { canCapture: () => true, revision: () => 1, subscribeInvalidation: () => () => {}, nodeBounds: node => ({ x: node.position.x, y: node.position.y, width: node.width!, height: node.height! }),
    customNode: (_node, _element) => ({ revision: () => 1, prepare(_target, restore) { const proxy = document.createElement('button'); proxy.setAttribute('aria-label', 'Custom step'); proxy.addEventListener('focus', () => restore()); return { proxy, suspended, resume: resumed, abort() {} } }, snapshotForExport: element => ({ element: element.cloneNode(true) as HTMLElement, dispose: disposed }) }),
    async stage() { throw new Error('not used') },
  }
  const canvas = createWorkflowCanvas(f.host, { nodes: [{ id: 'custom', label: 'Custom', type: 'custom', position: { x: 1000, y: 0 }, width: 100, height: 50 }], edges: [] }, { renderers: f.registry, onlyRenderVisibleElements: true, culling: capability })
  const root = f.host.querySelector<HTMLElement>('.graphkit-canvas')!; Object.defineProperties(root, { clientWidth: { value: 500 }, clientHeight: { value: 300 } }); const original = f.host.querySelector<HTMLElement>('[data-node-id="custom"]')!
  canvas.setViewport({ x: 0, y: 0, zoom: 1 }); f.flush(); const proxy = f.host.querySelector<HTMLElement>('[data-workflow-culling-proxy="custom"]')!
  expect(proxy).toBeTruthy(); expect(original.isConnected).toBe(false); proxy.focus(); expect(original.isConnected).toBe(true); expect(suspended).toHaveBeenCalledOnce(); expect(resumed).toHaveBeenCalledOnce(); canvas.destroy()
})

it('fails explicitly for connected open shadow content when no serializer is supplied', async () => {
  const f = setup(); const canvas = createWorkflowCanvas(f.host, { nodes: [{ id: 'custom', label: 'Custom', type: 'custom', position: { x: 0, y: 0 }, width: 100, height: 50 }], edges: [] }, { renderers: f.registry })
  await expect(canvas.exportPng({ rasterize: async () => new Blob(['png']) })).rejects.toThrow(/shadow/i); canvas.destroy()
})

it.each([false, true])('stages and cleans a %s detached custom renderer with its host serializer', async detached => {
  const f = setup(); const dispose = vi.fn(); const staged = vi.fn(); const resumed = vi.fn(); let stageFrame: HTMLIFrameElement | undefined
  const capability: WorkflowCanvasCullingCapability = { canCapture: () => true, canStageCustomScene: () => true, revision: () => 1, subscribeInvalidation: () => () => {},
    nodeBounds: node => ({ x: node.position.x, y: node.position.y, width: node.width!, height: node.height! }),
    customNode: () => ({ revision: () => 1, prepare(_element, restore) { const proxy = document.createElement('button'); proxy.addEventListener('focus', () => restore()); return { proxy, suspended() {}, resume: resumed, abort() {} } },
      snapshotForExport(element) { const copy = element.cloneNode(true) as HTMLElement; const container = copy.querySelector<HTMLElement>('[data-renderer-node]')!; container.textContent = 'Shadow content'; return { element: copy, dispose } },
    }),
    async stage({ scene, detached: missing, connectedCustom }) {
      staged(missing.map(item => item.id), connectedCustom?.map(item => item.id) ?? [])
      const iframe = document.createElement('iframe'); stageFrame = iframe; document.body.append(iframe); const childDoc = iframe.contentDocument!; const stagedScene = childDoc.importNode(scene, true) as HTMLElement; childDoc.body.append(stagedScene)
      for (const item of missing) stagedScene.querySelector(`[data-workflow-culling-proxy="${item.id}"]`)!.replaceWith(childDoc.importNode(item.element, true))
      for (const item of connectedCustom ?? []) stagedScene.querySelector(`[data-node-id="${item.id}"]`)!.replaceWith(childDoc.importNode(item.element, true))
      return { scene: stagedScene, dispose() { iframe.remove() } }
    },
  }
  const x = detached ? 1000 : 0; const canvas = createWorkflowCanvas(f.host, { nodes: [{ id: 'custom', label: 'Custom', type: 'custom', position: { x, y: 0 }, width: 100, height: 50 }], edges: [] }, { renderers: f.registry, onlyRenderVisibleElements: true, culling: capability })
  const root = f.host.querySelector<HTMLElement>('.graphkit-canvas')!; Object.defineProperties(root, { clientWidth: { value: 500 }, clientHeight: { value: 300 } }); canvas.setViewport({ x: 0, y: 0, zoom: 1 }); f.flush()
  let attempts = 0;
  const rasterize = vi.fn(async (_svg: string) => { expect(stageFrame?.isConnected).toBe(true); if (++attempts === 1) throw new PngCanvasCapacityError(); return new Blob(['png'], { type: 'image/png' }) }); await canvas.exportPng({ rasterize })
  expect(rasterize).toHaveBeenCalledTimes(2); expect(stageFrame?.isConnected).toBe(false);
  expect(staged).toHaveBeenCalledWith(detached ? ['custom'] : [], detached ? [] : ['custom']); expect(dispose).toHaveBeenCalledOnce()
  expect(rasterize.mock.calls[0]?.[0]).toContain('Shadow content'); canvas.destroy()
})

it('keeps serializer resources alive for a late stage after export cancellation', async () => {
  const f = setup(); const snapshotDispose = vi.fn(); const stageDispose = vi.fn(); let resolveStage!: (stage: { scene: HTMLElement; dispose(): void }) => void
  const stage = vi.fn(() => new Promise<{ scene: HTMLElement; dispose(): void }>(resolve => { resolveStage = resolve }))
  const capability: WorkflowCanvasCullingCapability = { canCapture: () => true, canStageCustomScene: () => true, revision: () => 1, subscribeInvalidation: () => () => {}, nodeBounds: () => null, stage,
    customNode: () => ({ revision: () => 1, prepare: () => null, snapshotForExport(element) { const copy = element.cloneNode(true) as HTMLElement; copy.querySelector<HTMLElement>('[data-renderer-node]')!.textContent = 'Snapshot'; return { element: copy, dispose: snapshotDispose } } }),
  }
  const canvas = createWorkflowCanvas(f.host, { nodes: [{ id: 'custom', label: 'Custom', type: 'custom', position: { x: 0, y: 0 }, width: 100, height: 50 }], edges: [] }, { renderers: f.registry, culling: capability })
  const controller = new AbortController(); const pending = canvas.exportPng({ signal: controller.signal, rasterize: async () => new Blob(['png']) })
  for (let index = 0; index < 10 && !stage.mock.calls.length; index++) await Promise.resolve()
  expect(stage).toHaveBeenCalledOnce(); controller.abort(); await expect(pending).rejects.toBeDefined(); expect(snapshotDispose).not.toHaveBeenCalled()
  resolveStage({ scene: document.createElement('div'), dispose: stageDispose }); await Promise.resolve(); await Promise.resolve(); await Promise.resolve()
  expect(stageDispose).toHaveBeenCalledOnce(); expect(snapshotDispose).toHaveBeenCalledOnce(); canvas.destroy()
})

it('does not export stale bounds after a serializer changes the host revision', async () => {
  const f = setup(); let revision = 1; const dispose = vi.fn()
  const capability: WorkflowCanvasCullingCapability = { canCapture: () => true, canStageCustomScene: () => true, revision: () => revision, subscribeInvalidation: () => () => {}, nodeBounds: () => null, async stage() { throw new Error('must not stage') },
    customNode: () => ({ revision: () => revision, prepare: () => null, snapshotForExport(element) { revision++; return { element: element.cloneNode(true) as HTMLElement, dispose } } }),
  }
  const canvas = createWorkflowCanvas(f.host, { nodes: [{ id: 'custom', label: 'Custom', type: 'custom', position: { x: 0, y: 0 }, width: 100, height: 50 }], edges: [] }, { renderers: f.registry, culling: capability })
  const rasterize = vi.fn(async () => new Blob(['png'], { type: 'image/png' }))
  await expect(canvas.exportPng({ rasterize })).rejects.toThrow(/changed/i); expect(rasterize).not.toHaveBeenCalled(); expect(dispose).toHaveBeenCalledOnce(); canvas.destroy()
})

it.each([false, true])('rejects a mixed custom export batch when a later connected serializer changes an earlier renderer (detached: %s)', async detached => {
  const f = setup(); let revisionA = 1; const disposeA = vi.fn(); const disposeB = vi.fn(); const stage = vi.fn(async () => { throw new Error('must not stage') });
  const capability: WorkflowCanvasCullingCapability = { canCapture: () => true, canStageCustomScene: () => true, revision: () => 1, subscribeInvalidation: () => () => {},
    nodeBounds: node => ({ x: node.position.x, y: node.position.y, width: node.width!, height: node.height! }), stage,
    customNode: node => ({ revision: () => node.id === 'a' ? revisionA : 1,
      prepare() { return { proxy: document.createElement('div'), suspended() {}, resume() {}, abort() {} } },
      snapshotForExport(element) { if (node.id === 'b') revisionA++; return { element: element.cloneNode(true) as HTMLElement, dispose: node.id === 'a' ? disposeA : disposeB } },
    }),
  }
  const canvas = createWorkflowCanvas(f.host, { nodes: [
    { id: 'a', label: 'A', type: 'custom', position: { x: detached ? 1000 : 0, y: 0 }, width: 100, height: 50 },
    { id: 'b', label: 'B', type: 'custom', position: { x: 0, y: 0 }, width: 100, height: 50 },
  ], edges: [] }, { renderers: f.registry, onlyRenderVisibleElements: true, culling: capability })
  const root = f.host.querySelector<HTMLElement>('.graphkit-canvas')!; Object.defineProperties(root, { clientWidth: { value: 500 }, clientHeight: { value: 300 } }); canvas.setViewport({ x: 0, y: 0, zoom: 1 }); f.flush()
  const rasterize = vi.fn(async () => new Blob(['png']))
  await expect(canvas.exportPng({ rasterize })).rejects.toThrow(/changed/i)
  expect(disposeA).toHaveBeenCalledOnce(); expect(disposeB).toHaveBeenCalledOnce(); expect(stage).not.toHaveBeenCalled(); expect(rasterize).not.toHaveBeenCalled(); canvas.destroy()
})

it.each([false, true])('keeps a custom edge connected while culling builtins only when its stage is certified (%s)', certified => {
  const f = setup(); f.registry.register('edge', 'host-edge', container => { const line = document.createElementNS('http://www.w3.org/2000/svg', 'path'); container.append(line); return { update() {}, dispose() {} } })
  const capability: WorkflowCanvasCullingCapability = { canCapture: () => true, canStageCustomScene: () => certified, revision: () => 1, subscribeInvalidation: () => () => {}, nodeBounds: node => ({ x: node.position.x, y: node.position.y, width: node.width!, height: node.height! }), async stage() { throw new Error('not used') } }
  const canvas = createWorkflowCanvas(f.host, { nodes: [
    { id: 'a', label: 'A', position: { x: 0, y: 0 }, width: 100, height: 50 },
    { id: 'b', label: 'B', position: { x: 150, y: 0 }, width: 100, height: 50 },
    { id: 'far', label: 'Far', position: { x: 1000, y: 0 }, width: 100, height: 50 },
  ], edges: [{ id: 'e', source: 'a', target: 'b', type: 'host-edge' }] }, { renderers: f.registry, onlyRenderVisibleElements: true, culling: capability })
  const root = f.host.querySelector<HTMLElement>('.graphkit-canvas')!; Object.defineProperties(root, { clientWidth: { value: 500 }, clientHeight: { value: 300 } }); canvas.setViewport({ x: 0, y: 0, zoom: 1 }); f.flush()
  expect(f.host.querySelector('[data-renderer-edge="e"]')).not.toBeNull()
  expect(!!f.host.querySelector('[data-workflow-culling-proxy="far"]')).toBe(certified)
  canvas.destroy()
})

it('culls a certified custom SVG edge as a unit, exports its snapshot and restores its original on focus', async () => {
  const f = setup(); const resume = vi.fn(); const dispose = vi.fn(); const stageDispose = vi.fn(); let original: SVGElement | undefined
  f.registry.register('edge', 'host-edge', container => { original = container as SVGElement; original.setAttribute('tabindex', '0'); const text = document.createElementNS('http://www.w3.org/2000/svg', 'text'); text.textContent = 'Custom connection'; container.append(text); return { update() {}, dispose() {} } })
  const capability: WorkflowCanvasCullingCapability = { canCapture: () => true, canStageCustomScene: () => true, revision: () => 1, subscribeInvalidation: () => () => {},
    nodeBounds: node => ({ x: node.position.x, y: node.position.y, width: node.width!, height: node.height! }), edgeBounds: () => ({ x: 900, y: -100, width: 600, height: 300 }),
    customEdge: () => ({ revision: () => 1, prepare(element, restore) { const proxy = document.createElementNS('http://www.w3.org/2000/svg', 'g'); proxy.setAttribute('tabindex', '0'); proxy.addEventListener('focus', () => restore(element)); return { proxy, suspended() {}, resume, abort() {} } }, snapshotForExport: element => ({ element: element.cloneNode(true) as SVGElement, dispose }) }),
    async stage({ root, detached, detachedEdges }) { const frame = document.createElement('iframe'); document.body.append(frame); const child = frame.contentDocument!; const copy = child.importNode(root, true) as HTMLElement; child.body.append(copy); const scene = copy.querySelector<HTMLElement>('[data-workflow-scene]')!;
      for (const item of detached) scene.querySelector(`[data-workflow-culling-proxy="${item.id}"]`)!.replaceWith(child.importNode(item.element, true));
      for (const item of detachedEdges) for (const part of item.parts) scene.querySelector(`[data-workflow-culling-edge-proxy="${item.id}"][data-workflow-culling-edge-part="${part.name}"]`)!.replaceWith(child.importNode(part.element, true));
      return { scene, dispose() { stageDispose(); frame.remove() } } },
  }
  const canvas = createWorkflowCanvas(f.host, { nodes: [{ id: 'a', label: 'A', position: { x: 1000, y: 0 }, width: 100, height: 50 }, { id: 'b', label: 'B', position: { x: 1200, y: 0 }, width: 100, height: 50 }], edges: [{ id: 'e', source: 'a', target: 'b', type: 'host-edge' }] }, { renderers: f.registry, onlyRenderVisibleElements: true, culling: capability })
  const root = f.host.querySelector<HTMLElement>('.graphkit-canvas')!; Object.defineProperties(root, { clientWidth: { value: 500 }, clientHeight: { value: 300 } }); canvas.setViewport({ x: 0, y: 0, zoom: 1 }); f.flush()
  const proxy = f.host.querySelector<SVGElement>('[data-workflow-culling-edge-proxy="e"][data-workflow-culling-edge-part="custom-edge"]')!; expect(proxy).toBeTruthy(); expect(original?.isConnected).toBe(false)
  const rasterize = vi.fn(async (source: string) => { expect(source).toContain('Custom connection'); return new Blob(['png'], { type: 'image/png' }) }); await canvas.exportPng({ rasterize }); expect(dispose).toHaveBeenCalledOnce(); expect(stageDispose).toHaveBeenCalledOnce()
  proxy.focus(); expect(original?.isConnected).toBe(true); expect(document.activeElement).toBe(original); expect(resume).toHaveBeenCalledOnce(); canvas.destroy()
})
