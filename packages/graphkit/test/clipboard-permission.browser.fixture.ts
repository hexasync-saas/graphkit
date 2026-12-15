// F35: copy/paste through the real async Clipboard API (navigator.clipboard) with the
// permission granted or denied through CDP. Denied must reject (never a silent empty paste)
// and leave the destination graph unchanged.
import { createWorkflowCanvas } from '../src/canvas.js';
import { copyWorkflowSelection, pasteWorkflowSelection } from '../src/clipboard.js';

const host = document.querySelector<HTMLElement>('#host')!;
Object.assign(window, { fixture: {
  async run(controlled: boolean) {
    host.replaceChildren();
    let proposed: string[] | undefined;
    const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'A', position: { x: 40, y: 40 }, width: 100, height: 40 }], edges: [] },
      { jumps: false, controlled: { nodes: controlled, edges: controlled }, onChange(next) { proposed = next.nodes.map(node => node.id); } });
    const before = canvas.graphState.getNodes().map(node => node.id);
    const out: Record<string, unknown> = { before };
    try {
      await copyWorkflowSelection(canvas.graphState, navigator.clipboard, { nodeIds: ['a'], measureNode: node => canvas.getNodeBounds(node.id) });
      out.copy = 'ok';
    } catch (error) { out.copy = (error as Error).name || String(error); }
    try {
      out.paste = await pasteWorkflowSelection(canvas.graphState, navigator.clipboard, { request: () => 'accept' });
    } catch (error) { out.paste = 'error:' + ((error as Error).name || String(error)); }
    out.after = canvas.graphState.getNodes().map(node => node.id);
    out.proposed = proposed;
    canvas.destroy();
    return out;
  },
} });
document.querySelector('#result')!.textContent = 'ready';
