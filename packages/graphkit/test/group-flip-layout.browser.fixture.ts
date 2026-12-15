import { createWorkflowCanvas, type WorkflowCanvasNode } from '../src/canvas.js';
import { planWorkflowGroupFlipLayout } from '../src/group-flip-layout.js';
import { createWorkflowLayeredLayout } from '../src/layout-layered.js';
import { createWorkflowGridLayout } from '../src/layout-grid.js';
import { createWorkflowLayoutController } from '../src/layout-controller.js';
import { createGraphState } from '../src/graph-state.js';
const result = document.querySelector<HTMLElement>('#result')!;
const settle = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
void (async () => {
  try {
    const outcomes = [];
    for (const create of [createWorkflowLayeredLayout, createWorkflowGridLayout]) {
      const host = document.querySelector<HTMLElement>('#host')!;
      const nodes: WorkflowCanvasNode[] = [
        { id: 'outer', label: 'Outer', position: { x: 50, y: 50 }, width: 500, height: 330, group: { expanded: true } },
        { id: 'inner', label: 'Inner', parentId: 'outer', position: { x: 50, y: 100 }, width: 180, height: 80, group: { expanded: false } },
        { id: 'child', label: 'Child', parentId: 'inner', position: { x: 10, y: 10 }, width: 260, height: 80 },
        { id: 'outside', label: 'Outside', position: { x: 650, y: 80 }, width: 100, height: 50 },
      ];
      const canvas = createWorkflowCanvas(host, { nodes, edges: [] }, { jumps: false }); canvas.setViewport({ x: 20, y: 30, zoom: 1 }); await settle();
      const element = (id: string) => host.querySelector<HTMLElement>(`[data-node-id="${id}"]`)!;
      const header = (id: string) => element(id).querySelector<HTMLElement>('[data-workflow-group-header]')!;
      const before = header('inner').getBoundingClientRect(); const outsideBefore = element('outside').getBoundingClientRect();
      const initial = element('inner').getBoundingClientRect(); const offset = { x: before.x - initial.x, y: before.y - initial.y };
      const request = canvas.requestGroupToggle('inner')!;
      const next = { nodes: nodes.map(node => node.id === 'inner' ? { ...node, group: { expanded: true } } : node), edges: [] };
      const plan = planWorkflowGroupFlipLayout({ graph: next, placed: nodes.filter(node => node.id !== 'child').map(node => ({ id: node.id, position: node.position, ...(node.id === 'inner' ? { headerOffset: offset } : {}) })), flippedIds: ['inner'], visibleIds: new Set(nodes.map(node => node.id)) });
      // Measure the resulting frame in a separate DOM canvas, using the same built-in renderer.
      const measure = (node: Readonly<WorkflowCanvasNode>, size: Readonly<{ width: number; height: number }>) => {
        const box = document.createElement('div'); box.style.cssText = 'position:fixed;left:-10000px;top:0;width:800px;height:600px'; document.body.append(box);
        const measurement = createWorkflowCanvas(box, { nodes: [{ ...node, parentId: undefined, position: { x: 0, y: 0 }, ...size }, { id: '__measure_child', label: '', parentId: node.id, position: { x: 0, y: 0 } }], edges: [] }, { jumps: false }); measurement.setViewport({ x: 0, y: 0, zoom: 1 });
        const frame = box.querySelector<HTMLElement>(`[data-node-id="${node.id}"]`)!; const h = frame.querySelector<HTMLElement>('[data-workflow-group-header]')!; const f = frame.getBoundingClientRect(), r = h.getBoundingClientRect();
        const measured = { x: r.x - f.x, y: r.y - f.y }; measurement.destroy(); box.remove(); return measured;
      };
      const state = createGraphState(plan.graph); let accept = false;
      const adapter = create({ pinned: plan.pinned, headerAnchors: plan.headerAnchors, headerOffset: measure });
      const controller = createWorkflowLayoutController({ state, adapters: { test: adapter }, request: () => accept ? 'accept' : 'reject' });
      const rejected = (await controller.run('test')) === 'cancelled' && state.getSnapshot().nodes.find(n => n.id === 'inner')!.position.x === 50 && canvas.getSnapshot().nodes.find(n => n.id === 'inner')!.group?.expanded === false;
      accept = true; const applied = await controller.run('test'); const accepted = applied === 'committed' && canvas.applyGroupLayout(request, state.getSnapshot());
      await settle(); const after = header('inner').getBoundingClientRect(), outsideAfter = element('outside').getBoundingClientRect();
      controller.dispose(); state.destroy();
      const current = canvas.getSnapshot();
      const currentFrame = element('inner').getBoundingClientRect();
      const closePlan = planWorkflowGroupFlipLayout({ graph: { nodes: current.nodes.map(node => node.id === 'inner' ? { ...node, group: { expanded: false } } : node), edges: current.edges }, placed: current.nodes.map(node => ({ id: node.id, position: node.position, ...(node.id === 'inner' ? { headerOffset: { x: after.x - currentFrame.x, y: after.y - currentFrame.y } } : {}) })), flippedIds: ['inner'], visibleIds: new Set(['outer', 'inner', 'outside']) });
      const closeState = createGraphState(closePlan.graph); const closeController = createWorkflowLayoutController({ state: closeState, adapters: { test: create({ pinned: closePlan.pinned, headerAnchors: closePlan.headerAnchors, headerOffset: measure }) }, request: () => 'accept' });
      const closeRequest = canvas.requestGroupToggle('inner')!;
      const closed = await closeController.run('test') === 'committed' && canvas.applyGroupLayout(closeRequest, closeState.getSnapshot());
      await settle(); const closedHeader = header('inner').getBoundingClientRect(); const closedOutside = element('outside').getBoundingClientRect();
      closeController.dispose(); closeState.destroy();
      // The parent closes while its nested child opens. Only the parent remains drawn.
      const combinedBefore = header('outer').getBoundingClientRect(); const combinedFrame = element('outer').getBoundingClientRect(); const combinedOutside = element('outside').getBoundingClientRect();
      const combinedGraph = canvas.getSnapshot();
      const combinedPlan = planWorkflowGroupFlipLayout({ graph: { nodes: combinedGraph.nodes.map(node => node.id === 'outer' ? { ...node, group: { expanded: false } } : node.id === 'inner' ? { ...node, group: { expanded: true } } : node), edges: combinedGraph.edges }, placed: combinedGraph.nodes.map(node => ({ id: node.id, position: node.position, ...(node.id === 'outer' ? { headerOffset: { x: combinedBefore.x - combinedFrame.x, y: combinedBefore.y - combinedFrame.y } } : {}) })), flippedIds: ['outer', 'inner'], visibleIds: new Set(['outer', 'outside']) });
      const combinedState = createGraphState(combinedPlan.graph); const combinedController = createWorkflowLayoutController({ state: combinedState, adapters: { failed: async () => { throw new Error('exercise fallback'); }, fallback: create({ pinned: combinedPlan.pinned, headerAnchors: combinedPlan.headerAnchors, headerOffset: measure }) }, request: () => 'accept' });
      const staleRequest = canvas.requestGroupToggle('outer')!; const combinedRequest = canvas.requestGroupToggle('inner')!;
      const usedFallback = await combinedController.run('failed', { fallback: 'fallback' }) === 'committed';
      const staleRejected = !canvas.applyGroupLayout(staleRequest, combinedState.getSnapshot());
      const combinedApplied = canvas.applyGroupLayout(combinedRequest, combinedState.getSnapshot());
      await settle(); const combinedAfter = header('outer').getBoundingClientRect(); const combinedOutsideAfter = element('outside').getBoundingClientRect(); const combinedOuterAfter = element('outer').getBoundingClientRect(); const combinedOutsideClear = combinedOutsideAfter.left >= combinedOuterAfter.right || combinedOutsideAfter.right <= combinedOuterAfter.left || combinedOutsideAfter.top >= combinedOuterAfter.bottom || combinedOutsideAfter.bottom <= combinedOuterAfter.top;
      const hiddenInner = !host.querySelector('[data-node-id="inner"]');
      combinedController.dispose(); combinedState.destroy(); canvas.destroy(); const disposed = !host.querySelector('[data-node-id]');
      outcomes.push({ create: create.name, combinedOutsideClear, rejected, accepted, closed, usedFallback, staleRejected, combinedApplied, hiddenInner, disposed, dx: after.x - before.x, dy: after.y - before.y, outsideDx: outsideAfter.x - outsideBefore.x, outsideDy: outsideAfter.y - outsideBefore.y, closeDx: closedHeader.x - before.x, closeDy: closedHeader.y - before.y, closeOutsideDx: closedOutside.x - outsideBefore.x, closeOutsideDy: closedOutside.y - outsideBefore.y, combinedDx: combinedAfter.x - combinedBefore.x, combinedDy: combinedAfter.y - combinedBefore.y, combinedOutsideDx: combinedOutsideAfter.x - combinedOutside.x, combinedOutsideDy: combinedOutsideAfter.y - combinedOutside.y });
    }
    result.textContent = JSON.stringify(outcomes);
  } catch (error) { result.textContent = `error ${String(error)}`; }
})();
