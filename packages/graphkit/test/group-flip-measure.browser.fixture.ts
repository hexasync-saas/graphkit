import { createWorkflowCanvas, type WorkflowCanvasNode } from '../src/canvas.js';
import { createWorkflowLayeredLayout } from '../src/layout-layered.js';
import { createWorkflowGridLayout } from '../src/layout-grid.js';

(async () => {
  try {
    const reports = [];
    for (const kind of ['layered', 'grid'] as const) for (const nested of [false, true]) for (const collapse of [false, true]) {
      const host = document.createElement('div'); Object.assign(host.style, { width: '800px', height: '600px' }); document.body.append(host);
      const nodes: WorkflowCanvasNode[] = [
        ...(nested ? [{ id: 'outer', label: 'Outer', position: { x: 20, y: 20 }, width: 600, height: 300, group: { expanded: true } }] : []),
        { id: 'g', label: 'G', position: { x: 50, y: 50 }, width: collapse ? 300 : 160, height: collapse ? 150 : 80, origin: [0.5, 0.5], ...(nested ? { parentId: 'outer' } : {}), group: { expanded: collapse } },
        { id: 'c', label: 'C', parentId: 'g', position: { x: 10, y: 10 }, width: 240, height: 70 },
        { id: 'o', label: 'O', position: { x: 600, y: 100 }, width: 100, height: 50 },
      ];
      const canvas = createWorkflowCanvas(host, { nodes, edges: [] }, { jumps: false }); const request = canvas.requestGroupToggle('g')!;
      const header = () => host.querySelector<HTMLElement>('[data-node-id="g"] [data-workflow-group-header]')!;
      const before = header().getBoundingClientRect(); const oldViewport = canvas.getViewport(); const root = host.querySelector<HTMLElement>('.graphkit-canvas')!.getBoundingClientRect();
      const anchor = { x: (before.x - root.x - oldViewport.x) / oldViewport.zoom, y: (before.y - root.y - oldViewport.y) / oldViewport.zoom };
      const next = { nodes: nodes.map(node => node.id === 'g' ? { ...node, width: 160, height: 80, group: { expanded: !collapse } } : node), edges: [] };
      const lease = canvas.prepareGroupFlipLayout(next, ['g']);
      let failed = false; try { lease.headerOffset(next.nodes.find(node => node.id === 'g')!, { width: 0, height: 0 }); } catch { failed = true; }
      const cleaned = !host.querySelector('[data-workflow-group-measure]');
      const factory = kind === 'layered' ? createWorkflowLayeredLayout : createWorkflowGridLayout;
      const layout = factory({ pinned: lease.plan.pinned, headerAnchors: lease.plan.headerAnchors, headerOffset: lease.headerOffset });
      const positions = await layout(lease.plan.graph, { direction: 'down', signal: new AbortController().signal });
      const positionsById = new Map(positions.map(item => [item.id, item])); const laid = { nodes: next.nodes.map(node => ({ ...node, ...positionsById.get(node.id) })), edges: [] };
      const current = lease.isCurrent(); const applied = canvas.applyGroupLayout(request, laid);
      const after = header().getBoundingClientRect(); const newViewport = canvas.getViewport(); const newRoot = host.querySelector<HTMLElement>('.graphkit-canvas')!.getBoundingClientRect();
      const newAnchor = { x: (after.x - newRoot.x - newViewport.x) / newViewport.zoom, y: (after.y - newRoot.y - newViewport.y) / newViewport.zoom };
      reports.push({ kind, nested, collapse, failed, cleaned, current, applied, screenDelta: { x: after.x - before.x, y: after.y - before.y }, anchorDelta: { x: newAnchor.x - anchor.x, y: newAnchor.y - anchor.y }, outside: positionsById.get('o')?.position, groupWidth: positionsById.get('g')?.width });
      lease.dispose(); canvas.destroy(); host.remove();
    }
    document.body.dataset.result = JSON.stringify(reports);
  } catch (error) { document.body.dataset.result = `error ${String((error as Error).stack)}`; }
})();
