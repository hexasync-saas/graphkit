// F14 extra snap-extent probes (companion to snap-extent-hierarchy.browser.fixture.ts).
// A-sibling: a non-dragged child (extent 'parent') of an expanded group; its sibling is dragged and snapped.
//   Host CSS widens the non-dragged child past its parent when the sibling sits at the snapped left 99.
// A-group: the group itself is dragged and snapped; host CSS widens its extent-'parent' child past the group.
// B-refuse / B-fit: host ancestor translate + uniform scale, canvas nodeOrigin [0.5, 0.5]. The step is dragged
//   95 flow px toward a target whose left edge is 99; B-refuse widens the step past extent [0,600] at left 99
//   (snap must be refused), B-fit keeps it inside (snap must be kept).
import { createWorkflowCanvas, type WorkflowCanvasCullingCapability } from '../src/canvas.js';

type Box = { left: number; right: number; top: number; bottom: number };

async function run() {
  await document.fonts.ready;
  const query = new URLSearchParams(location.search);
  const scenario = query.get('scenario') ?? 'A-sibling';
  const controlled = query.has('controlled');
  const isB = scenario.startsWith('B');
  // Diagnostic variants (SCENARIO=B-fit-notransform / B-fit-noorigin) isolate one host dimension.
  const transformed = isB && !scenario.includes('notransform'); const originated = isB && !scenario.includes('noorigin');
  const ancestorScale = transformed ? 1.25 : 1;
  const host = document.querySelector<HTMLElement>('#host')!;
  if (transformed) { host.style.transform = 'translate(13px, 9px) scale(1.25)'; host.style.transformOrigin = '0 0'; }
  const style = document.createElement('style'); document.head.append(style);
  const dragged = scenario === 'A-sibling' ? 'sib' : scenario === 'A-group' ? 'grp' : 'step';
  let width = 500; let revision = 0; let invalidate = () => {};
  const culling: WorkflowCanvasCullingCapability = {
    canCapture: () => true, revision: () => revision,
    subscribeInvalidation(listener) { invalidate = listener; return () => {}; },
    nodeBounds: node => node.id === dragged ? { x: 0, y: 0, width, height: node.height ?? 100 } : { x: 0, y: 0, width: node.width ?? 50, height: node.height ?? 50 },
    async stage() { throw new Error('No export in this probe.'); },
  };
  const extent = [[0, 0], [600, 500]] as const;
  const target = originated ? { id: 'target', label: 'Target', position: { x: 124, y: 225 }, width: 50, height: 50 } : { id: 'target', label: 'Target', position: { x: 99, y: 400 }, width: 50, height: 50 };
  const initial = scenario === 'A-sibling' ? [
    { id: 'grp', label: 'Group', position: { x: 0, y: 0 }, width: 600, height: 300, extent, group: { expanded: true } },
    { id: 'sib', label: 'Sib', parentId: 'grp', extent: 'parent' as const, position: { x: 0, y: 0 }, width, height: 100 },
    { id: 'kid', label: 'Kid', parentId: 'grp', extent: 'parent' as const, position: { x: 20, y: 150 }, width: 40, height: 30 },
  ] : scenario === 'A-group' ? [
    { id: 'grp', label: 'Group', position: { x: 0, y: 0 }, width, height: 300, extent, group: { expanded: true } },
    { id: 'kid', label: 'Kid', parentId: 'grp', extent: 'parent' as const, position: { x: 20, y: 150 }, width: 40, height: 30 },
  ] : [
    { id: 'step', label: 'Step', position: originated ? { x: 250, y: 50 } : { x: 0, y: 0 }, width, height: 100, extent },
  ];
  let proposal: number | undefined; let record = false;
  const canvas = createWorkflowCanvas(host, { nodes: initial, edges: [] }, {
    onlyRenderVisibleElements: true, culling, jumps: false,
    alignment: { tolerance: 5, snap: true },
    ...(originated ? { nodeOrigin: [0.5, 0.5] as const } : {}),
    controlled: { nodes: controlled },
    onChange(next) { if (record) proposal = next.nodes.find(node => node.id === dragged)?.position.x; },
  });
  try {
    canvas.setViewport({ x: -1500, y: 0, zoom: 1 });
    for (let frame = 0; frame < 30 && !host.querySelector(`[data-workflow-culling-proxy="${dragged}"]`); frame++) await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
    const culled = !!host.querySelector(`[data-workflow-culling-proxy="${dragged}"]`);
    // Diagnostic variant B-fit-int keeps the integer declared width (no fractional restore).
    if (!scenario.includes('int')) { width = 500.4; style.textContent = `[data-node-id="${dragged}"] { width: 500.4px !important; }`; } revision++; invalidate();
    canvas.setGraph({ nodes: [...initial.map(node => ({ ...canvas.graphState.getNode(node.id)! })), target], edges: [] });
    const rule = scenario === 'A-sibling' ? `[data-workflow-scene]:has([data-node-id="sib"][style*="left: 99px"]) [data-node-id="kid"] { width: 700px !important }`
      : scenario === 'A-group' ? `[data-workflow-scene]:has([data-node-id="grp"][style*="left: 99px"]) [data-node-id="kid"] { width: 600px !important }`
      : scenario.startsWith('B-refuse') ? `[data-node-id="step"][style*="left: 99px"] { width: 700.2px !important }`
      : scenario.includes('int') ? '' : `[data-node-id="step"][style*="left: 99px"] { width: 500.4px !important }`;
    style.textContent += ' ' + rule;
    canvas.setViewport({ x: 0, y: 0, zoom: 1 });
    canvas.setAutoPanPolicy({ node: { enabled: false } });
    const node = host.querySelector<HTMLElement>(`[data-node-id="${dragged}"]`)!;
    const root = host.querySelector<HTMLElement>('.graphkit-canvas')!;
    const scene = host.querySelector<HTMLElement>('[data-workflow-scene]')!;
    const before = graphX();
    const origin = node.getBoundingClientRect();
    const startX = origin.left + 10; const startY = origin.top + 10;
    node.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: 1, button: 0, clientX: startX, clientY: startY }));
    // Decision 9: client deltas map through the host transform, so 95 flow px is 95 x ancestor scale client px.
    const travel = 95 * ancestorScale;
    root.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, pointerId: 1, button: 0, clientX: startX + travel, clientY: startY }));
    const scale = ancestorScale; const sceneBox = scene.getBoundingClientRect();
    const box = (id: string): Box | undefined => { const r = host.querySelector(`[data-node-id="${id}"]`)?.getBoundingClientRect(); return r && { left: (r.left - sceneBox.left) / scale, right: (r.right - sceneBox.left) / scale, top: (r.top - sceneBox.top) / scale, bottom: (r.bottom - sceneBox.top) / scale }; };
    const boxes = Object.fromEntries(['grp', 'sib', 'kid', 'step', 'target'].flatMap(id => { const b = box(id); return b ? [[id, b]] : []; }));
    const previewLeft = Number.parseFloat(node.style.left);
    const kidParent = host.querySelector<HTMLElement>('[data-node-id="kid"]')?.parentElement;
    const kidParentIsScene = kidParent ? kidParent === scene : undefined;
    const guideX = host.querySelector('[data-alignment-guide="x"]')?.getAttribute('x1') ?? null;
    record = true;
    root.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerId: 1, button: 0, clientX: startX + travel, clientY: startY }));
    return { scenario, controlled, culled, previewLeft, boxes, guideX, path: guideX === null ? 'fail-closed' : 'snap-kept', proposal, before, graphPosition: graphX(), kidParentIsScene };
  } finally { canvas.destroy(); style.remove(); }
  function graphX() { return canvas.graphState.getNode(dragged)?.position.x; }
}

void run().catch(error => ({ error: String(error) })).then(result => fetch('/result', { method: 'POST', body: JSON.stringify(result) }));
