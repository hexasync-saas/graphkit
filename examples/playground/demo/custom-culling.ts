import '@beehexa/graphkit/theme.css';
import { createWorkflowCanvas, createWorkflowRendererRegistry, type WorkflowCanvasCullingCapability, type WorkflowCanvasRendererContext } from '@beehexa/graphkit';
import './style.css';

const host = document.querySelector<HTMLElement>('#canvas'); const status = document.querySelector<HTMLElement>('#status');
if (!host || !status) throw new Error('Custom culling demo controls are missing.');
let revision = 0; const listeners = new Set<() => void>();
const invalidate = () => { revision++; for (const listener of [...listeners]) listener(); };
const waitWithAbort = <T>(pending: PromiseLike<T>, signal: AbortSignal): Promise<T> => new Promise((resolve, reject) => {
  const abort = () => { signal.removeEventListener('abort', abort); reject(signal.reason); };
  signal.addEventListener('abort', abort, { once: true }); if (signal.aborted) { abort(); return; }
  Promise.resolve(pending).then(value => { signal.removeEventListener('abort', abort); resolve(value); }, error => { signal.removeEventListener('abort', abort); reject(error); });
});
const computedCss = (element: HTMLElement) => { const style = getComputedStyle(element); const copy = document.createElement('span').style; for (let index = 0; index < style.length; index++) { const name = style.item(index); copy.setProperty(name, style.getPropertyValue(name), style.getPropertyPriority(name)); } return copy.cssText; };
const registry = createWorkflowRendererRegistry<WorkflowCanvasRendererContext>(failure => { status.textContent = String(failure.error); });
registry.register('node', 'custom-demo', container => {
  const shadow = (container as HTMLElement).attachShadow({ mode: 'open' }); const button = document.createElement('button'); let clicks = 0;
  button.type = 'button'; button.textContent = 'Custom step: 0'; button.addEventListener('click', event => { event.stopPropagation(); button.textContent = `Custom step: ${++clicks}`; invalidate(); }); shadow.append(button);
  return { update() {}, dispose() { button.remove(); } };
});
registry.register('edge', 'custom-demo-edge', container => {
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path'); path.setAttribute('fill', 'none'); path.setAttribute('stroke', 'var(--bh-diagram-edge)'); path.setAttribute('stroke-width', '2'); container.append(path);
  return { update(context) { path.setAttribute('d', context.geometry?.path ?? ''); }, dispose() { path.remove(); } };
});
const capability: WorkflowCanvasCullingCapability = {
  revision: () => revision, canCapture: () => true, canStageCustomScene: () => true,
  subscribeInvalidation(listener) { listeners.add(listener); return () => { listeners.delete(listener); }; },
  nodeBounds(node) { return { x: node.position.x, y: node.position.y, width: node.width!, height: node.height! }; },
  customNode(node) {
    if (node.type !== 'custom-demo') return null;
    let savedCss: string | undefined;
    return {
      revision: () => revision,
      prepare(element, restore) {
        const source = element.querySelector<HTMLElement>('[data-renderer-node]')?.shadowRoot?.querySelector<HTMLButtonElement>('button');
        if (!source) return null; savedCss = computedCss(source);
        const proxy = document.createElement('button'); proxy.textContent = 'Custom step'; proxy.setAttribute('aria-label', 'Custom step');
        proxy.addEventListener('focus', () => { const target = element.querySelector<HTMLElement>('[data-renderer-node]')?.shadowRoot?.querySelector<HTMLButtonElement>('button'); restore(target ?? undefined); });
        return { proxy, suspended() {}, resume() {}, abort() {} };
      },
      snapshotForExport(element) {
        const copy = element.cloneNode(true) as HTMLElement; const source = element.querySelector<HTMLElement>('[data-renderer-node]')?.shadowRoot?.querySelector<HTMLButtonElement>('button');
        const target = copy.querySelector<HTMLElement>('[data-renderer-node]'); if (!source || !target) throw new Error('Custom renderer cannot be serialized.');
        const css = source.isConnected ? computedCss(source) : savedCss; if (css === undefined) throw new Error('Custom renderer style snapshot is unavailable.');
        const content = document.createElement('span'); content.style.cssText = css; content.textContent = source.textContent; target.append(content);
        return { element: copy, dispose() {} };
      },
    };
  },
  edgeBounds(edge) { return edge.id === 'remote-link' ? { x: 900, y: -500, width: 1000, height: 1000 } : null; },
  customEdge(edge, part) {
    if (edge.id !== 'remote-link' || part !== 'edge') return null;
    return {
      revision: () => revision,
      prepare(element, restore) {
        const proxy = document.createElementNS('http://www.w3.org/2000/svg', 'g'); proxy.setAttribute('tabindex', '0'); proxy.setAttribute('aria-label', 'Remote custom connection');
        proxy.addEventListener('focus', () => restore(element));
        return { proxy, suspended() {}, resume() {}, abort() {} };
      },
      snapshotForExport(element) { return { element: element.cloneNode(true) as SVGElement, dispose() {} }; },
    };
  },
  async stage({ root, scene: _scene, detached, connectedCustom, detachedEdges, signal }) {
    signal.throwIfAborted(); const frame = document.createElement('iframe'); frame.setAttribute('sandbox', 'allow-same-origin'); frame.setAttribute('aria-hidden', 'true'); frame.tabIndex = -1;
    Object.assign(frame.style, { position: 'fixed', left: '-10000px', top: '0', width: `${root.clientWidth}px`, height: `${root.clientHeight}px`, pointerEvents: 'none' }); document.body.append(frame);
    try {
      const child = frame.contentDocument!; for (const attribute of [...document.documentElement.attributes]) child.documentElement.setAttribute(attribute.name, attribute.value);
      for (const style of document.head.querySelectorAll('style, link[rel="stylesheet"]')) {
        const copy = child.importNode(style, true) as HTMLElement;
        if (copy instanceof child.defaultView!.HTMLLinkElement) { const ready = new Promise<void>((resolve, reject) => { copy.onload = () => resolve(); copy.onerror = () => reject(new Error('Stage stylesheet failed.')); }); child.head.append(copy); await waitWithAbort(ready, signal); signal.throwIfAborted(); }
        else child.head.append(copy);
      }
      const rootCopy = child.importNode(root, true) as HTMLElement; child.body.append(rootCopy); const stageScene = rootCopy.querySelector<HTMLElement>('[data-workflow-scene]'); if (!stageScene) throw new Error('Stage scene is missing.');
      for (const item of detached) { const proxy = stageScene.querySelector(`[data-workflow-culling-proxy="${CSS.escape(item.id)}"]`); if (!proxy) throw new Error('A node proxy is missing.'); proxy.replaceWith(child.importNode(item.element, true)); }
      for (const item of connectedCustom ?? []) { const node = stageScene.querySelector(`[data-node-id="${CSS.escape(item.id)}"]`); if (!node) throw new Error('A connected custom node is missing.'); node.replaceWith(child.importNode(item.element, true)); }
      for (const item of detachedEdges) for (const part of item.parts) { const proxy = stageScene.querySelector(`[data-workflow-culling-edge-proxy="${CSS.escape(item.id)}"][data-workflow-culling-edge-part="${CSS.escape(part.name)}"]`); if (!proxy) throw new Error('An edge proxy is missing.'); proxy.replaceWith(child.importNode(part.element, true)); }
      if (child.fonts) await waitWithAbort(child.fonts.ready, signal); signal.throwIfAborted(); return { scene: stageScene, dispose() { frame.remove(); } };
    } catch (error) { frame.remove(); throw error; }
  },
};
const canvas = createWorkflowCanvas(host, { nodes: [
  { id: 'start', label: 'Start', position: { x: 0, y: 0 }, width: 160, height: 56 },
  { id: 'custom', label: 'Custom step', type: 'custom-demo', position: { x: 1200, y: 0 }, width: 160, height: 56, style: { overflow: 'hidden' } },
  { id: 'remote', label: 'Remote step', position: { x: 1550, y: 0 }, width: 160, height: 56 },
], edges: [{ id: 'link', source: 'start', target: 'custom' }, { id: 'remote-link', source: 'custom', target: 'remote', type: 'custom-demo-edge' }] }, { renderers: registry, onlyRenderVisibleElements: true, culling: capability, jumps: false });
document.querySelector<HTMLButtonElement>('#focus')!.addEventListener('click', () => { canvas.focusNode('custom'); });
document.querySelector<HTMLButtonElement>('#export')!.addEventListener('click', async () => {
  try { const blob = await canvas.exportPng(); const url = URL.createObjectURL(blob); const link = document.createElement('a'); link.href = url; link.download = 'custom-workflow.png'; link.click(); URL.revokeObjectURL(url); status.textContent = 'Export complete'; }
  catch (error) { status.textContent = error instanceof Error ? error.message : String(error); }
});
window.addEventListener('pagehide', () => { listeners.clear(); canvas.destroy(); }, { once: true });
