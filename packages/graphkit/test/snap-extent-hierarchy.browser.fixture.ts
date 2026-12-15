// F14/F35 snap-extent hierarchy probe. The step is culled, restored with host CSS
// (as in culling-fit-invalidation --snap-extent), then dragged 95 flow px toward a
// target whose left edge is 99. Snapping to 99 makes position-dependent CSS widen the
// step beyond its extent [0, 600], so the snap must be rejected (left stays at 95).
// Scenario varies one hierarchy/host dimension at a time.
import { createWorkflowCanvas, type WorkflowCanvasCullingCapability } from '../src/canvas.js';
import { createWorkflowRendererRegistry } from '../src/index.js';

async function run() {
  await document.fonts.ready;
  const query = new URLSearchParams(location.search);
  const scenario = query.get('scenario') ?? 'base';
  const controlled = query.has('controlled');
  const zoom = scenario === 'zoom233' ? 2.33 : 1;
  const ancestorScale = scenario === 'ancestor-scale' ? 1.25 : 1;
  const host = document.querySelector<HTMLElement>('#host')!;
  if (scenario === 'ancestor-translate') host.style.transform = 'translate(7px, 5px)';
  if (scenario === 'ancestor-scale') { host.style.transform = 'scale(1.25)'; host.style.transformOrigin = '0 0'; }
  const style = document.createElement('style'); document.head.append(style);
  let width = 500; let revision = 0; let invalidate = () => {};
  const culling: WorkflowCanvasCullingCapability = {
    canCapture: () => true, revision: () => revision,
    subscribeInvalidation(listener) { invalidate = listener; return () => {}; },
    nodeBounds: () => ({ x: 0, y: 0, width, height: 100 }),
    async stage() { throw new Error('No export in this probe.'); },
    // Custom renderers are culled only through a host lease; its proxy carries the same marker as a built-in proxy.
    customNode: () => ({ revision: () => 1, prepare() { const proxy = document.createElement('div'); proxy.dataset.workflowCullingProxy = 'step'; return { proxy, suspended() {}, resume() {}, abort() {} }; } }),
  };
  const registry = createWorkflowRendererRegistry(error => { throw error.error; });
  registry.register('node', 'probe', container => { const body = document.createElement('div'); body.textContent = 'Custom'; body.style.cssText = 'width:100%;height:100%'; container.append(body); return { update() {}, dispose() { body.remove(); } }; });
  const extent = [[0, 0], [600, 500]] as const;
  const step = {
    id: 'step', label: 'Step', position: { x: 0, y: 0 }, width, height: 100, extent,
    ...(scenario === 'custom' ? { type: 'probe' } : {}),
    ...(scenario === 'group' || scenario === 'group-child' ? { group: { expanded: true } } : {}),
  };
  let proposal: number | undefined; let record = false;
  const canvas = createWorkflowCanvas(host, { nodes: [step], edges: [] }, {
    onlyRenderVisibleElements: true, culling, jumps: false, renderers: registry,
    alignment: { tolerance: 5 * zoom, snap: true },
    navigation: { maxZoom: 3 },
    controlled: { nodes: controlled },
    onChange(next) { if (record) proposal = next.nodes.find(node => node.id === 'step')?.position.x; },
  });
  try {
    canvas.setViewport({ x: -1500, y: 0, zoom: 1 });
    for (let frame = 0; frame < 30 && !host.querySelector('[data-workflow-culling-proxy="step"]'); frame++) await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
    const culled = !!host.querySelector('[data-workflow-culling-proxy="step"]');
    width = 500.4; style.textContent = `[data-node-id="step"] { width: 500.4px !important; }`; revision++; invalidate();
    canvas.setGraph({ nodes: [
      { ...canvas.graphState.getNode('step')! },
      ...(scenario === 'group-child' ? [{ id: 'kid', label: 'Kid', parentId: 'step', position: { x: 20, y: 40 }, width: 40, height: 30 }] : []),
      { id: 'target', label: 'Target', position: { x: 99, y: 200 }, width: 50, height: 50 },
    ], edges: [] });
    const rule = ` [data-node-id="step"][style*="left: 99px"] { width: 700.2px !important }`;
    if (scenario !== 'mutate') style.textContent += rule;
    canvas.setViewport({ x: 0, y: 0, zoom });
    canvas.setAutoPanPolicy({ node: { enabled: false } });
    const node = host.querySelector<HTMLElement>('[data-node-id="step"]')!;
    const root = host.querySelector<HTMLElement>('.graphkit-canvas')!;
    const origin = node.getBoundingClientRect();
    const startX = origin.left + 10; const startY = origin.top + 10;
    node.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: 1, button: 0, clientX: startX, clientY: startY }));
    if (scenario === 'mutate') style.textContent += rule; // host CSS changes after mount and during the gesture
    // Decision 9: the canvas maps client deltas through the browser-composed host transform, so 95 flow px is
    // 95 x zoom x ancestor scale client px (the previous travel of 95 x zoom compensated for the old zoom-only mapping).
    const travel = 95 * zoom * ancestorScale;
    root.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, pointerId: 1, button: 0, clientX: startX + travel, clientY: startY }));
    const scale = zoom * ancestorScale;
    const sceneLeft = root.querySelector<HTMLElement>('[data-node-id="target"]')!.getBoundingClientRect().left - 99 * scale;
    const rect = node.getBoundingClientRect();
    const previewLeft = Number.parseFloat(node.style.left);
    const renderedLeft = (rect.left - sceneLeft) / scale; const renderedRight = (rect.right - sceneLeft) / scale;
    const kid = host.querySelector<HTMLElement>('[data-node-id="kid"]')?.getBoundingClientRect();
    const guideX = host.querySelector('[data-alignment-guide="x"]')?.getAttribute('x1') ?? null;
    record = true;
    root.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerId: 1, button: 0, clientX: startX + travel, clientY: startY }));
    const graphPosition = canvas.graphState.getNode('step')?.position.x;
    return { scenario, controlled, culled, zoom: canvas.getViewport().zoom, previewLeft, renderedLeft, renderedRight, guideX, proposal, graphPosition,
      kidLeft: kid ? (kid.left - sceneLeft) / scale : undefined };
  } finally { canvas.destroy(); style.remove(); }
}

void run().catch(error => ({ error: String(error) })).then(result => fetch('/result', { method: 'POST', body: JSON.stringify(result) }));
