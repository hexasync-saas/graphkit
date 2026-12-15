import '@beehexa/graphkit/theme.css';
import { createWorkflowCanvas, createWorkflowProgressiveGeometryHost, type WorkflowCanvasEdge, type WorkflowCanvasNode } from '@beehexa/graphkit';
import './style.css';

const host = document.querySelector<HTMLElement>('#canvas'); const status = document.querySelector<HTMLElement>('#status');
if (!host || !status) throw new Error('Progressive demo controls are missing.');
const nodes: WorkflowCanvasNode[] = Array.from({ length: 8 }, (_, index) => ({ id: `step-${index}`, label: `Step ${index + 1}`, position: { x: index * 205, y: index % 2 ? 90 : 0 }, width: 160, height: 56 }));
const edges: WorkflowCanvasEdge[] = nodes.slice(1).map((node, index) => ({ id: `link-${index}`, source: nodes[index]!.id, target: node.id }));
let revision = 0;
const capability = createWorkflowProgressiveGeometryHost<WorkflowCanvasNode, WorkflowCanvasEdge>({
  revision: () => revision,
  nodeRect: node => ({ id: node.id, x: node.position.x, y: node.position.y, w: node.width!, h: node.height!, shape: node.shape, parent: node.parentId }),
  edgeRoute: edge => ({ id: edge.id, source: edge.source, target: edge.target, sourcePort: edge.sourcePort, targetPort: edge.targetPort }),
});
const canvas = createWorkflowCanvas(host, { nodes, edges }, { jumps: false, progressive: { geometry: capability, priorityIds: ['step-7'] } });
status.textContent = 'Mounting workflow';
canvas.lifecycle.subscribe(event => { if (event.snapshot.nodesMeasured) status.textContent = 'Workflow ready'; if (event.type === 'error') status.textContent = event.diagnostic.message; });
document.querySelector<HTMLButtonElement>('#focus')!.addEventListener('click', () => { canvas.focusNode('step-7'); });
document.querySelector<HTMLButtonElement>('#restart')!.addEventListener('click', () => location.reload());
document.querySelector<HTMLButtonElement>('#export')!.addEventListener('click', async () => {
  try { const blob = await canvas.exportPng(); const url = URL.createObjectURL(blob); const link = document.createElement('a'); link.href = url; link.download = 'workflow.png'; link.click(); URL.revokeObjectURL(url); }
  catch (error) { status.textContent = error instanceof Error ? error.message : String(error); }
});
const invalidate = () => { revision++; };
const styles = new MutationObserver(invalidate); styles.observe(document.documentElement, { attributes: true }); styles.observe(document.head, { childList: true, subtree: true, attributes: true, characterData: true });
document.fonts?.addEventListener('loadingdone', invalidate); document.fonts?.addEventListener('loadingerror', invalidate);
window.addEventListener('pagehide', () => { styles.disconnect(); document.fonts?.removeEventListener('loadingdone', invalidate); document.fonts?.removeEventListener('loadingerror', invalidate); canvas.destroy(); }, { once: true });
