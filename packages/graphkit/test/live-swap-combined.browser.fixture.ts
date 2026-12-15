import { createWorkflowCanvas, type WorkflowCanvasRendererContext, type WorkflowCanvasNode } from '../src/canvas.js';
import { createWorkflowRendererRegistry } from '../src/renderer-registry.js';
// F24: live theme (CSS token), language (setTexts/setAccessibility) and node renderer swap in one session.
const host = document.querySelector<HTMLElement>('#host')!; const controlled = location.search.includes('controlled');
const log: string[] = []; const errors: string[] = []; const seen: Record<string, { version: string; selected: boolean | undefined }> = {};
const renderers = createWorkflowRendererRegistry<WorkflowCanvasRendererContext>(failure => errors.push(`${failure.phase} ${String(failure.error)}`));
const factory = (version: string) => (container: Element, context: WorkflowCanvasRendererContext) => {
  const body = document.createElement('div'); body.dataset.version = version; body.style.cssText = 'width:100%;height:100%;box-sizing:border-box;background:var(--bh-diagram-node-fill)'; container.append(body);
  const set = (next: WorkflowCanvasRendererContext) => { body.textContent = `${version}:${(next.state as WorkflowCanvasNode).label}`; seen[next.id] = { version, selected: (next.state as WorkflowCanvasNode).selected }; };
  set(context); log.push(`mount ${version} ${context.id}`);
  return { update: set, dispose() { log.push(`dispose ${version} ${context.id}`); body.remove(); } };
};
renderers.register('node', 'custom', factory('v1'));
// Edge, edge-label and handle renderers (F24 extension). Their lifecycle goes to `parts`, so the node log is unchanged.
const parts: string[] = []; const partSeen: Record<string, { version: string; selected?: boolean; path?: string }> = {};
const svgPart = (kind: string, version: string) => (container: Element, context: WorkflowCanvasRendererContext) => {
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path'); path.dataset.part = kind; path.dataset.version = version; path.setAttribute('fill', 'none'); path.setAttribute('stroke', 'var(--bh-diagram-node-fill)'); path.setAttribute('stroke-width', '3'); container.append(path);
  const set = (next: WorkflowCanvasRendererContext) => { path.setAttribute('d', next.geometry.path ?? ''); partSeen[`${kind}:${next.id}`] = { version, selected: (next.state as { selected?: boolean }).selected, path: next.geometry.path }; };
  set(context); parts.push(`mount ${kind} ${version} ${context.id}`);
  return { update: set, dispose() { parts.push(`dispose ${kind} ${version} ${context.id}`); path.remove(); } };
};
const htmlPart = (kind: string, version: string) => (container: Element, context: WorkflowCanvasRendererContext) => {
  const body = document.createElement('span'); body.dataset.part = kind; body.dataset.version = version; body.style.cssText = 'display:block;width:100%;height:100%;box-sizing:border-box;background:var(--bh-diagram-node-fill)'; container.append(body);
  const set = (next: WorkflowCanvasRendererContext) => { body.textContent = kind === 'edge-label' ? `${version}:${(next.state as { label?: string }).label ?? ''}` : ''; partSeen[`${kind}:${next.id}`] = { version, selected: (next.state as { selected?: boolean }).selected }; };
  set(context); parts.push(`mount ${kind} ${version} ${context.id}`);
  return { update: set, dispose() { parts.push(`dispose ${kind} ${version} ${context.id}`); body.remove(); } };
};
renderers.register('edge', 'wire', svgPart('edge', 'v1')); renderers.register('edge-label', 'tag', htmlPart('edge-label', 'v1')); renderers.register('handle', 'knob', htmlPart('handle', 'v1'));
void document.fonts.ready.then(() => {
  const canvas = createWorkflowCanvas(host, { nodes: [
    { id: 'a', label: 'Alpha', type: 'custom', selected: true, position: { x: 40, y: 60 }, width: 140, height: 60 },
    { id: 'b', label: 'Beta', selected: true, position: { x: 300, y: 60 }, width: 140, height: 60 },
    { id: 'c', label: 'Gamma', position: { x: 40, y: 260 }, width: 140, height: 60, handles: [{ id: 'out', kind: 'source', side: 'right', type: 'knob' }] },
    { id: 'd', label: 'Delta', position: { x: 300, y: 260 }, width: 140, height: 60, handles: [{ id: 'in', kind: 'target', side: 'left', type: 'knob' }] },
  ], edges: [{ id: 'e', source: 'a', target: 'b', label: 'Link', labelType: 'tag' }, { id: 'f', source: 'c', target: 'd', sourceHandle: 'out', targetHandle: 'in', type: 'wire', selected: true }] }, { jumps: false, renderers, controlled: { nodes: controlled, edges: controlled } } as any);
  canvas.graphState.subscribeProposals(event => { if (!controlled || (event.collection !== 'nodes' && event.collection !== 'edges')) return; const graph = canvas.getSnapshot(); const list = (event.collection === 'nodes' ? graph.nodes : graph.edges) as { id: string }[]; for (const change of event.changes) if (change.type === 'update') Object.assign(list.find(item => item.id === change.id)!, (change as any).patch); canvas.graphState.sync(graph); });
  canvas.setViewport({ x: 37, y: 21, zoom: 1.3 });
  const el = (id: string) => host.querySelector<HTMLElement>(`[data-node-id="${id}"]`)!;
  const elements = { a: el('a'), b: el('b'), edge: host.querySelector('[data-edge-id="e"]') };
  const hitOf = (id: string) => host.querySelector<SVGPathElement>(`[data-edge-hit="${id}"]`);
  const box = (node: Element | null | undefined) => { if (!node) return null; const r = node.getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height }; };
  const partEl = (kind: string, scope: Element | null = host) => scope?.querySelector<HTMLElement | SVGElement>(`[data-part="${kind}"]`) ?? null;
  const parts0 = { c: el('c'), d: el('d'), hitE: hitOf('e'), hitF: hitOf('f'), edgeF: host.querySelector('[data-edge-id="f"]') };
  // Any descendant painted with the theme token resolves to its computed value.
  const fills = (id: string) => [el(id), ...el(id).querySelectorAll<HTMLElement>('*')].flatMap(node => { const s = getComputedStyle(node); return [s.backgroundColor, s.fill]; });
  Object.assign(window, { fixture: {
    sample() {
      const v = canvas.getViewport(); const r = el('b').getBoundingClientRect();
      return { errors: [...errors], log: [...log], seen: JSON.parse(JSON.stringify(seen)), viewport: { x: v.x, y: v.y, zoom: v.zoom }, selected: canvas.getSelectedNodes().map(n => n.id).sort(),
        sameElements: { a: elements.a === el('a'), b: elements.b === el('b'), edge: elements.edge === host.querySelector('[data-edge-id="e"]') },
        ariaA: el('a').getAttribute('aria-label'), ariaB: el('b').getAttribute('aria-label'), minimap: host.querySelector('[aria-label][class*="minimap" i], [class*="minimap" i] [aria-label]')?.getAttribute('aria-label') ?? null,
        fillsA: fills('a'), fillsB: fills('b'), textA: el('a').querySelector<HTMLElement>('[data-version]')?.textContent ?? null, versionA: el('a').querySelector<HTMLElement>('[data-version]')?.dataset.version ?? null,
        parts: [...parts], partSeen: JSON.parse(JSON.stringify(partSeen)), selectedEdges: canvas.getSelectedEdges().map(e => e.id).sort(),
        samePartElements: { c: parts0.c === el('c'), d: parts0.d === el('d'), hitE: parts0.hitE === hitOf('e'), hitF: parts0.hitF === hitOf('f'), edgeF: parts0.edgeF === host.querySelector('[data-edge-id="f"]') },
        partGeometry: { hitE: hitOf('e')?.getAttribute('d') ?? null, hitF: hitOf('f')?.getAttribute('d') ?? null, edgePath: partEl('edge')?.getAttribute('d') ?? null, edgeBox: box(partEl('edge')), labelBox: box(partEl('edge-label')), handleC: box(partEl('handle', el('c'))), handleD: box(partEl('handle', el('d'))), rectC: box(el('c')), rectD: box(el('d')) },
        partVersions: { edge: partEl('edge')?.dataset.version ?? null, label: partEl('edge-label')?.dataset.version ?? null, labelText: partEl('edge-label')?.textContent ?? null, handleC: partEl('handle', el('c'))?.dataset.version ?? null, handleD: partEl('handle', el('d'))?.dataset.version ?? null },
        rectB: { x: r.x, y: r.y, width: r.width, height: r.height }, selectedAttrA: el('a').getAttribute('aria-selected') ?? el('a').className };
    },
    theme() { host.style.setProperty('--bh-diagram-node-fill', 'rgb(11, 22, 33)'); return true; },
    language() { canvas.setTexts({ accessibility: { nodeRelations: (label, incoming, outgoing) => `Nút ${label}; vào ${incoming.length}; ra ${outgoing.length}` }, minimap: 'Bản đồ nhỏ' }); return true; },
    renderer() { renderers.register('node', 'custom', factory('v2')); return true; },
    edgeRenderer() { renderers.register('edge', 'wire', svgPart('edge', 'v2')); return true; },
    labelRenderer() { renderers.register('edge-label', 'tag', htmlPart('edge-label', 'v2')); return true; },
    handleRenderer() { renderers.register('handle', 'knob', htmlPart('handle', 'v2')); return true; },
  } });
  (document.querySelector('#result') as HTMLElement).textContent = 'ready';
});
