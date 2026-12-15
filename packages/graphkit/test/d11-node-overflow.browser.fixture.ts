// D11: onNodeContentOverflow must report against the rendered box, whatever sizes it:
// model width/height, inline style, host stylesheet, or nothing (auto). Ancestor transforms
// must not change the verdict (D9 interaction).
import { createWorkflowCanvas, type WorkflowCanvasNode } from '../src/canvas.js';

const frame = () => new Promise<void>(r => requestAnimationFrame(() => r()));
const LONG = 'Fetch every open sales order and reconcile the inventory ledger for each warehouse location. '.repeat(6);
type Case = { consumer?: string; late?: boolean; noObserver?: boolean; sizing: 'model' | 'style' | 'sheet' | 'max-sheet' | 'auto'; ancestor?: string; title: 'short' | 'long'; shape?: 'rect' | 'hexagon' };
const cases: Record<string, Case> = {};
for (const sizing of ['model', 'style', 'sheet', 'max-sheet', 'auto'] as const) for (const title of ['short', 'long'] as const) cases[`${sizing}-${title}`] = { sizing, title };
// Consumer styling the Vue Flow way: plain CSS, no !important, must win over library defaults.
cases['consumer-ellipsis-long'] = { sizing: 'model', title: 'long', consumer: '[data-node-id="n"] [data-card-field="title"] { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }' };
cases['consumer-clip-long'] = { sizing: 'model', title: 'long', consumer: '[data-node-id="n"] [data-card-rows] { overflow: hidden; }' };
cases['sheet-late-long'] = { sizing: 'sheet', title: 'long', late: true };
cases['sheet-late-noobserver-long'] = { sizing: 'sheet', title: 'long', late: true, noObserver: true };
for (const title of ['short', 'long'] as const) { cases[`style-hexagon-${title}`] = { sizing: 'style', title, shape: 'hexagon' }; cases[`model-scale-${title}`] = { sizing: 'model', title, ancestor: 'scale(1.25)' }; cases[`model-rotate-${title}`] = { sizing: 'model', title, ancestor: 'rotate(30deg)' }; }

async function runCase(c: Case) {
  const stage = document.querySelector<HTMLElement>('#stage')!; stage.replaceChildren();
  const wrap = document.createElement('div'); wrap.style.cssText = `display:inline-block;margin:200px;${c.ancestor ? `transform:${c.ancestor}` : ''}`; stage.append(wrap);
  const host = document.createElement('div'); host.style.cssText = 'width:800px;height:500px'; wrap.append(host);
  const sheet = document.createElement('style'); stage.append(sheet);
  const savedRO = window.ResizeObserver; if (c.noObserver) Object.defineProperty(window, 'ResizeObserver', { configurable: true, writable: true, value: undefined });
  if (c.consumer) sheet.textContent = c.consumer;
  if (c.sizing === 'sheet' && !c.late) sheet.textContent = '[data-node-id="n"] { width: 220px !important; height: 90px !important; }';
  if (c.sizing === 'max-sheet') sheet.textContent = '[data-node-id="n"] { width: 220px !important; max-height: 90px !important; }';
  const node: WorkflowCanvasNode = { id: 'n', position: { x: 40, y: 40 }, ...(c.shape ? { shape: c.shape } : {}), cardLook: { title: c.title === 'long' ? LONG : 'Fetch', icon: 'T', subtitle: 'Item' },
    ...(c.sizing === 'model' ? { width: 260, height: 140 } : c.sizing === 'style' ? { style: { width: '260px', height: '140px' } } : {}) } as WorkflowCanvasNode;
  const reports: string[] = [];
  const canvas = createWorkflowCanvas(host, { nodes: [node], edges: [] }, { jumps: false, onNodeContentOverflow: r => reports.push(r.status) });
  try {
    canvas.setViewport({ x: 0, y: 0, zoom: 1 });
    for (let i = 0; i < 6; i++) await frame();
    // Host CSS that constrains the box after mount (no graph change) must re-run the advisory.
    if (c.late) { sheet.textContent = '[data-node-id="n"] { width: 220px !important; height: 90px !important; }'; for (let i = 0; i < 6; i++) await frame(); }
    const el = host.querySelector<HTMLElement>('[data-node-id="n"]')!;
    const title = el.querySelector<HTMLElement>('[data-card-field="title"]')!; const tcs = getComputedStyle(title);
    return { titleWhiteSpace: tcs.whiteSpace, titleLines: Math.round(title.getBoundingClientRect().height / parseFloat(tcs.lineHeight || '16')), reports, last: reports.at(-1) ?? null, w: el.offsetWidth, h: el.offsetHeight, scrollH: el.scrollHeight };
  } finally { canvas.destroy(); Object.defineProperty(window, 'ResizeObserver', { configurable: true, writable: true, value: savedRO }); }
}
async function run() {
  await document.fonts.ready;
  const out: Record<string, unknown> = {};
  for (const [name, c] of Object.entries(cases)) { try { out[name] = await runCase(c); } catch (e) { out[name] = { error: String(e) }; } }
  return out;
}
void run().catch(error => ({ error: String(error) })).then(result => fetch('/result', { method: 'POST', body: JSON.stringify(result) }));
