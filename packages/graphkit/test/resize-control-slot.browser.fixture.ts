// F08 / CAP-3 (proposal): host content in every resize control still resizes by mouse, touch and keyboard, in RTL and at
// zoom ≠ 1, and the per-position decoration stays visible under it.
import { createWorkflowCanvas, type WorkflowCanvas, type WorkflowResizeControlRenderContext } from '../src/canvas.js';
const host = document.querySelector<HTMLElement>('#host')!;
let canvas: WorkflowCanvas | undefined; let log: string[] = []; let disposed = 0; let clicks: string[] = [];
const make = (config: { dir?: 'rtl'; zoom?: number; autoScale?: boolean; handles?: string[]; renderer?: boolean; interactive?: boolean; css?: string; fail?: string } = {}) => {
  canvas?.destroy(); host.replaceChildren(); log = []; disposed = 0; clicks = []; document.querySelector('#hook')?.remove();
  if (config.css) { const style = document.createElement('style'); style.id = 'hook'; style.textContent = config.css; document.head.append(style); } host.dir = config.dir ?? 'ltr';
  canvas = createWorkflowCanvas(host, { nodes: [{ id: 'n', label: 'Node', position: { x: 100, y: 100 }, width: 200, height: 120, selected: true, resizable: true, resizeAutoScale: config.autoScale,
    resizeControls: config.handles ? { handles: config.handles as never } : undefined,
    resizeAppearance: { positions: { se: { className: 'corner-se', style: { backgroundColor: 'rgb(255, 0, 0)' } } } } }], edges: [] }, {
    renderResizeControl: config.renderer === false ? undefined : (container, context: WorkflowResizeControlRenderContext) => {
      const dot = document.createElement('i'); dot.className = 'host-dot'; dot.dataset.control = context.control;
      Object.assign(dot.style, { display: 'block', width: context.variant === 'line' ? '100%' : '6px', height: context.variant === 'line' ? '100%' : '6px', background: 'rgb(0, 0, 255)' }); container.append(dot);
      log.push(`mount:${context.control}:${context.direction}:${context.enabled}`);
      if (config.fail === context.control) throw new Error('mount failed');
      if (config.interactive && (context.control === 'se' || context.control === 'line-e')) {
        // Interactive content: opts in with pointer-events:auto and keeps its press by stopping pointerdown.
        const act = document.createElement('button'); act.type = 'button'; act.className = 'act'; act.dataset.control = context.control; act.setAttribute('aria-label', 'Act');
        Object.assign(act.style, { pointerEvents: 'auto', position: 'absolute', padding: '0', width: '10px', height: '10px', ...(context.control === 'line-e' ? { top: '75%', left: '50%', transform: 'translate(-50%, -50%)' } : {}) });
        act.addEventListener('pointerdown', event => event.stopPropagation()); act.addEventListener('click', () => clicks.push(context.control)); container.append(act);
      }
      return { update: next => log.push(`update:${next.control}:${next.width}x${next.height}:${next.enabled}`), dispose: () => { disposed++; } };
    } } as never);
  canvas.setViewport({ x: 0, y: 0, zoom: config.zoom ?? 1 });
};
// A line's content fills the line; its quarter point avoids the side handle at the line's centre.
const rect = (selector: string) => { const e = host.querySelector<HTMLElement>(selector); if (!e) return null; const r = e.getBoundingClientRect(); const f = selector.includes('line-') ? 0.25 : 0.5; return { x: r.x + r.width * (r.width > r.height ? f : 0.5), y: r.y + r.height * (r.height > r.width ? f : 0.5), width: r.width, height: r.height }; };
Object.assign(window, { fixture: {
  make, rect,
  read() { const n = canvas!.graphState.getNode('n')!; return { width: n.width, height: n.height, x: n.position.x, y: n.position.y, log: [...log], disposed, clicks: [...clicks] }; },
  glyph(control: string) { const button = host.querySelector<HTMLElement>(`[data-resize-handle=${control}]`)!; const g = button.querySelector<HTMLElement>('[data-resize-glyph]')!; const cs = getComputedStyle(g); return { content: button.hasAttribute('data-resize-content'), visibility: cs.visibility, background: cs.backgroundColor }; },
  hit(selector: string) { const p = rect(selector)!; return document.elementFromPoint(p.x, p.y)?.closest('[data-resize-handle],[data-resize-line]')?.outerHTML.slice(0, 60) ?? null; },
  decoration() { const d = host.querySelector<HTMLElement>('[data-resize-handle=se] [data-resize-decoration=handle]')!; const r = d.getBoundingClientRect(); return { className: d.className, background: getComputedStyle(d).backgroundColor, visible: r.width > 0 && r.height > 0 && getComputedStyle(d).visibility !== 'hidden' && !!d.offsetParent }; },
  label(control: string) { return host.querySelector(`[data-resize-handle=${control}]`)!.getAttribute('aria-label'); },
  focus(control: string) { host.querySelector<HTMLElement>(`[data-resize-handle=${control}]`)!.focus(); return document.activeElement?.getAttribute('data-resize-handle'); },
  setHandles(handles: string[]) { canvas!.graphState.updateNode('n', { resizeControls: { handles: handles as never } }); },
  destroy() { canvas!.destroy(); canvas = undefined; return disposed; },
} });
make();
document.querySelector('#result')!.textContent = 'ready';
