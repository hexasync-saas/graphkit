// F35 (CAP-5): copy -> nested paste -> align -> move, with undo and redo after every step, through one
// WorkflowHistory. MODE=managed accepts at once; MODE=controlled is a controlled host that defers every
// acceptance (canvas proposals, paste plan and history travel) to a later macrotask, then syncs.
import { createWorkflowCanvas } from '../src/canvas.js';
import { copyWorkflowSelection, pasteWorkflowSelection } from '../src/clipboard.js';
import { createWorkflowHistory, type WorkflowHistoryRequest } from '../src/history.js';

const mode = document.documentElement.dataset.mode === 'controlled' ? 'controlled' : 'managed';
const host = document.querySelector<HTMLElement>('#host')!;
const frame = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
const later = () => new Promise(resolve => setTimeout(resolve, 0));
const canvas = createWorkflowCanvas(host, { nodes: [
  { id: 'g', label: 'Group', position: { x: 40, y: 40 }, width: 300, height: 220, group: { expanded: true } },
  { id: 'a', label: 'A', parentId: 'g', position: { x: 20, y: 60 }, width: 80, height: 40 },
  { id: 'b', label: 'B', parentId: 'g', position: { x: 140, y: 140 }, width: 80, height: 40 },
  { id: 'c', label: 'C', position: { x: 420, y: 60 }, width: 80, height: 40 },
], edges: [{ id: 'e', source: 'a', target: 'b' }] }, { jumps: false, ...(mode === 'controlled' ? { controlled: { nodes: true, edges: true } } : {}) } as any);
const state = canvas.graphState;
// Deferred controlled host: queue every canvas proposal, accept it on a later macrotask.
const queued: (() => void)[] = [];
if (mode === 'controlled') state.subscribeProposals(event => {
  queued.push(() => {
    const next = state.getSnapshot(); const list = (next as any)[event.collection] as { id: string }[];
    for (const change of event.changes as any[]) {
      if (change.type === 'update') { const item = list.find(entry => entry.id === change.id); if (item) Object.assign(item, change.patch); }
      else if (change.type === 'replace') { const index = list.findIndex(entry => entry.id === change.id); if (index >= 0) list[index] = change.item; }
      else if (change.type === 'add') list.push(change.item);
      else if (change.type === 'remove') { const index = list.findIndex(entry => entry.id === change.id); if (index >= 0) list.splice(index, 1); }
    }
    state.sync(next);
  });
});
const flush = async () => { await later(); while (queued.length) queued.shift()!(); await frame(); };
const graph = () => state.getSnapshot().nodes.map(node => ({ id: node.id, parentId: node.parentId ?? null, x: node.position.x, y: node.position.y })).sort((p, q) => p.id.localeCompare(q.id));
const edges = () => state.getSnapshot().edges.map(edge => `${edge.id}:${edge.source}>${edge.target}`).sort();
const snap = () => ({ nodes: graph(), edges: edges() });
const history = createWorkflowHistory(state);
const travel = async (direction: 'undo' | 'redo') => {
  let deferred: WorkflowHistoryRequest<any, any> | undefined;
  const outcome = history[direction](request => { if (mode === 'managed') return 'accept'; deferred = request; return 'defer'; });
  if (deferred) { const request = deferred; await later(); state.sync(request.after, { source: request.proposalId }); }
  await frame(); return { outcome, graph: snap() };
};
const select = (ids: string[]) => { const next = state.getSnapshot(); for (const node of next.nodes) (node as any).selected = ids.includes(node.id); state.sync(next); };
let text = ''; const clipboard = { async writeText(value: string) { text = value; }, async readText() { return text; } };
void (async () => {
  await document.fonts.ready; await frame();
  const out: Record<string, unknown> = { mode };
  const s0 = snap(); out.s0 = s0;
  // 1. copy: no graph change, nothing to undo.
  await copyWorkflowSelection(state, clipboard, { nodeIds: ['g'] });
  out.copy = { graph: snap(), undo: await travel('undo'), redo: await travel('redo') };
  // 2. nested paste (group + children + inner edge).
  history.begin();
  let plan: any; const pasted = await pasteWorkflowSelection(state, clipboard, { offset: { x: 0, y: 300 }, request: value => { if (mode === 'managed') return 'accept'; plan = value; return 'defer'; } });
  if (plan) { await later(); state.sync(plan.after); }
  await frame(); out.pasteCommit = history.commit(); out.pasted = pasted;
  const s1 = snap(); out.s1 = s1; out.paste = { undo: await travel('undo'), redo: await travel('redo') };
  // 3. align the pasted children left.
  select(['a-copy', 'b-copy']); await frame();
  history.begin(); out.alignOutcome = canvas.alignSelected('left'); await flush(); out.alignCommit = history.commit();
  const s2 = snap(); out.s2 = s2; out.align = { undo: await travel('undo'), redo: await travel('redo') };
  // 4. move them with the keyboard (Alt+ArrowDown on a focused selected node moves the selection 1 flow px).
  select(['a-copy', 'b-copy']); await frame();
  const element = host.querySelector<HTMLElement>('[data-node-id="a-copy"]'); out.overlay = !!element;
  history.begin(); element?.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', altKey: true, bubbles: true, cancelable: true })); await flush(); out.moveCommit = history.commit();
  const s3 = snap(); out.s3 = s3; out.move = { undo: await travel('undo'), redo: await travel('redo') };
  // Whole chain back to the start and forward again.
  out.chainUndo = [await travel('undo'), await travel('undo'), await travel('undo'), await travel('undo')];
  out.chainRedo = [await travel('redo'), await travel('redo'), await travel('redo'), await travel('redo')];
  history.dispose(); canvas.destroy();
  document.querySelector('#result')!.textContent = JSON.stringify(out);
})().catch(error => { document.querySelector('#result')!.textContent = JSON.stringify({ error: String(error?.stack ?? error) }); });
