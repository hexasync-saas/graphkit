import '@beehexa/graphkit/theme.css';
import { createWorkflowCanvas, workflowCullingRouteBounds, type WorkflowCanvas, type WorkflowCanvasCullingCapability } from '@beehexa/graphkit';
import './style.css';

const host = document.querySelector<HTMLElement>('#canvas'); const status = document.querySelector<HTMLElement>('#status');
if (!host || !status) throw new Error('Culling demo controls are missing.');
let revision = 0; const listeners = new Set<() => void>(); let canvas: WorkflowCanvas;
const changed = () => { revision++; for (const listener of [...listeners]) listener(); };
const observer = new MutationObserver(changed); observer.observe(document.documentElement, { attributes: true }); observer.observe(document.head, { childList: true, subtree: true, characterData: true, attributes: true });
document.fonts?.addEventListener('loadingdone', changed); document.fonts?.addEventListener('loadingerror', changed);
const awaitWithAbort = <T>(pending: Promise<T>, signal: AbortSignal): Promise<T> => new Promise((resolve, reject) => {
  const abort = () => { signal.removeEventListener('abort', abort); reject(signal.reason); };
  signal.addEventListener('abort', abort, { once: true });
  if (signal.aborted) { abort(); return; }
  pending.then(value => { signal.removeEventListener('abort', abort); resolve(value); }, error => { signal.removeEventListener('abort', abort); reject(error); });
});
const capability: WorkflowCanvasCullingCapability = {
  revision: () => revision,
  canCapture: () => { try { for (const sheet of [...document.styleSheets, ...document.adoptedStyleSheets]) void sheet.cssRules; return true; } catch { return false; } },
  subscribeInvalidation(listener) { listeners.add(listener); return () => { listeners.delete(listener); }; },
  nodeBounds(_node, element) {
    // This demo only certifies border-box visuals clipped by its own node style.
    // Unknown filters, shadows, outlines or overflow remain connected.
    const style = getComputedStyle(element);
    if (!['hidden', 'clip'].includes(style.overflowX) || !['hidden', 'clip'].includes(style.overflowY) || (style.overflowClipMargin && style.overflowClipMargin !== '0px') || (style.boxShadow && style.boxShadow !== 'none') || (style.filter && style.filter !== 'none') || (style.outlineStyle && style.outlineStyle !== 'none')) return null;
    const rect = element.getBoundingClientRect(); if (!(rect.width > 0 && rect.height > 0)) return null;
    const a = canvas.screenToFlowPosition({ x: rect.left, y: rect.top }, { snapToGrid: false }); const b = canvas.screenToFlowPosition({ x: rect.right, y: rect.bottom }, { snapToGrid: false });
    return { x: a.x, y: a.y, width: b.x - a.x, height: b.y - a.y };
  },
  edgeBounds(edge, geometry, parts) {
    // This demo certifies only its own marker-free, label-free paths and hit targets.
    if (edge.id !== 'distant-edge' || parts.some(part => !['path', 'hit'].includes(part.name))) return null;
    for (const { element } of parts) {
      const style = getComputedStyle(element); const width = Number.parseFloat(style.strokeWidth || element.getAttribute('stroke-width') || '0');
      if (!Number.isFinite(width) || width > 32 || (style.filter && style.filter !== 'none') || element.hasAttribute('marker-start') || element.hasAttribute('marker-end')) return null;
    }
    return workflowCullingRouteBounds(geometry, 32);
  },
  async stage({ root, scene, detached, detachedEdges, signal }) {
    signal.throwIfAborted(); const frame = document.createElement('iframe'); frame.setAttribute('sandbox', 'allow-same-origin'); frame.setAttribute('aria-hidden', 'true'); frame.tabIndex = -1;
    Object.assign(frame.style, { position: 'fixed', left: '-10000px', top: '0', width: `${root.clientWidth}px`, height: `${root.clientHeight}px`, pointerEvents: 'none' });
    document.body.append(frame);
    try {
      const stageDoc = frame.contentDocument!;
      for (const attribute of [...document.documentElement.attributes]) stageDoc.documentElement.setAttribute(attribute.name, attribute.value);
      for (const style of document.head.querySelectorAll('style, link[rel="stylesheet"]')) {
        const copy = stageDoc.importNode(style, true) as HTMLElement;
        if (copy instanceof stageDoc.defaultView!.HTMLLinkElement) {
          const loaded = new Promise<void>((resolve, reject) => { copy.onload = () => resolve(); copy.onerror = () => reject(new Error('A staged stylesheet failed to load.')); });
          stageDoc.head.append(copy); await awaitWithAbort(loaded, signal);
        } else stageDoc.head.append(copy);
        signal.throwIfAborted();
      }
      stageDoc.adoptedStyleSheets = document.adoptedStyleSheets.map(sheet => { const copy = new stageDoc.defaultView!.CSSStyleSheet(); copy.replaceSync([...sheet.cssRules].map(rule => rule.cssText).join('\n')); return copy; });
      const ancestors: HTMLElement[] = []; for (let element = root.parentElement; element && element !== document.body; element = element.parentElement) ancestors.push(element);
      let parent: HTMLElement = stageDoc.body; for (const ancestor of ancestors.reverse()) { const copy = stageDoc.importNode(ancestor, false) as HTMLElement; parent.append(copy); parent = copy; }
      const rootCopy = stageDoc.importNode(root, true) as HTMLElement; parent.append(rootCopy);
      const sceneCopy = rootCopy.querySelector<HTMLElement>('[data-workflow-scene]'); if (!sceneCopy) throw new Error('The staged scene is missing.');
      const nodes = new Map(detached.map(item => [item.id, item.element]));
      for (const proxy of sceneCopy.querySelectorAll<HTMLElement>('[data-workflow-culling-proxy]')) { const element = nodes.get(proxy.dataset.workflowCullingProxy ?? ''); if (!element) throw new Error('A staged node is missing.'); proxy.replaceWith(stageDoc.importNode(element, true)); }
      const edges = new Map(detachedEdges.map(item => [item.id, new Map(item.parts.map(part => [part.name, part.element]))]));
      for (const proxy of sceneCopy.querySelectorAll<SVGElement>('[data-workflow-culling-edge-proxy]')) { const part = edges.get(proxy.dataset.workflowCullingEdgeProxy ?? '')?.get(proxy.dataset.workflowCullingEdgePart ?? ''); if (!part) throw new Error('A staged edge part is missing.'); proxy.replaceWith(stageDoc.importNode(part, true)); }
      if (stageDoc.fonts) await awaitWithAbort(stageDoc.fonts.ready, signal); signal.throwIfAborted(); return { scene: sceneCopy, dispose: () => frame.remove() };
    } catch (error) { frame.remove(); throw error; }
  },
  onFallback: () => { status.textContent = 'Culling unavailable; all steps remain connected.'; },
};
canvas = createWorkflowCanvas(host, { nodes: [
  { id: 'start', label: 'Start', position: { x: 0, y: 0 }, width: 160, height: 56, style: { overflow: 'hidden' } },
  { id: 'process', label: 'Process', position: { x: 1000, y: 0 }, width: 160, height: 56, style: { overflow: 'hidden' } },
  { id: 'finish', label: 'Finish', position: { x: 2000, y: 0 }, width: 160, height: 56, style: { overflow: 'hidden' } },
], edges: [{ id: 'distant-edge', source: 'process', target: 'finish', markerStart: null, markerEnd: null }] }, { onlyRenderVisibleElements: true, culling: capability });
status.textContent = 'Culling enabled for eligible built-in steps.';
document.querySelector<HTMLButtonElement>('#theme')!.addEventListener('click', () => { changed(); document.documentElement.dataset.theme = document.documentElement.dataset.theme === 'light' ? 'dark' : 'light'; });
document.querySelector<HTMLButtonElement>('#export')!.addEventListener('click', () => { void canvas.exportPng().then(blob => { const url = URL.createObjectURL(blob); const a = document.createElement('a'); a.href = url; a.download = 'workflow.png'; a.click(); URL.revokeObjectURL(url); status.textContent = 'PNG exported.'; }, error => { status.textContent = `Export failed: ${error instanceof Error ? error.message : String(error)}`; }); });
window.addEventListener('pagehide', () => { canvas.destroy(); observer.disconnect(); document.fonts?.removeEventListener('loadingdone', changed); document.fonts?.removeEventListener('loadingerror', changed); }, { once: true });
