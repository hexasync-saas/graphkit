// F18: the overflow advisory reports the card's rendered layout box, unrounded and zoom-independent,
// in the same flow px as its fractional content rects (offsetWidth/Height round to whole px).
import { createWorkflowCanvas, type WorkflowCanvasNode } from '../src/canvas.js';

const frame = () => new Promise<void>(r => requestAnimationFrame(() => r()));
async function runCase(zoom: number, sizing: 'sheet' | 'integer') {
  const stage = document.querySelector<HTMLElement>('#stage')!; stage.replaceChildren();
  const host = document.createElement('div'); host.style.cssText = 'width:800px;height:500px'; stage.append(host);
  const sheet = document.createElement('style'); stage.append(sheet);
  sheet.textContent = sizing === 'sheet' ? '[data-node-id="n"] { width: 220.4px !important; height: 90.6px !important; }' : '[data-node-id="n"] { width: 220px !important; height: 90px !important; }';
  const node = { id: 'n', position: { x: 40, y: 40 }, cardLook: { title: 'Fetch', icon: 'T', subtitle: 'Item' } } as WorkflowCanvasNode;
  const reports: { status: string; bounds: { width: number; height: number } | null }[] = [];
  const canvas = createWorkflowCanvas(host, { nodes: [node], edges: [] }, { jumps: false, onNodeContentOverflow: r => reports.push({ status: r.status, bounds: r.bounds ? { width: r.bounds.width, height: r.bounds.height } : null }) });
  try {
    canvas.setViewport({ x: 0, y: 0, zoom });
    for (let i = 0; i < 6; i++) await frame();
    const el = host.querySelector<HTMLElement>('[data-node-id="n"]')!; const rect = el.getBoundingClientRect();
    return { zoom, sizing, last: reports.at(-1) ?? null, rendered: { width: rect.width / zoom, height: rect.height / zoom }, offset: { width: el.offsetWidth, height: el.offsetHeight } };
  } finally { canvas.destroy(); }
}
// F18 corner-shape: the top-left corner radii are 1.5x the content's top-left offset, so a round or bevel corner
// clears the content and a notch or scoop corner covers it (CSS Borders 4 superellipse).
async function cornerCanvas(css: string) {
  const stage = document.querySelector<HTMLElement>('#stage')!; stage.replaceChildren();
  const host = document.createElement('div'); host.style.cssText = 'width:800px;height:500px'; stage.append(host);
  const sheet = document.createElement('style'); sheet.textContent = `[data-node-id="n"] { width: 220px !important; height: 90px !important; border-radius: 0 !important; } [data-node-id="n"] [data-card-field="title"] { white-space: nowrap; } ${css}`; stage.append(sheet);
  const node = { id: 'n', position: { x: 40, y: 40 }, cardLook: { title: 'Fetch' } } as WorkflowCanvasNode;
  const reports: { status: string; content: { x: number; y: number } | null }[] = [];
  const canvas = createWorkflowCanvas(host, { nodes: [node], edges: [] }, { jumps: false, onNodeContentOverflow: r => reports.push({ status: r.status, content: r.contentBounds ? { x: r.contentBounds.x, y: r.contentBounds.y } : null }) });
  try {
    canvas.setViewport({ x: 0, y: 0, zoom: 1 });
    for (let i = 0; i < 6; i++) await frame();
    return { last: reports.at(-1) ?? null, computed: getComputedStyle(host.querySelector('[data-node-id="n"]')!).getPropertyValue('corner-top-left-shape') };
  } finally { canvas.destroy(); }
}
async function runCorner(shape: string) {
  const content = (await cornerCanvas('')).last?.content; if (!content) return { shape, error: 'no content bounds' };
  const shaped = await cornerCanvas(`[data-node-id="n"] { border-top-left-radius: ${content.x * 1.5}px ${content.y * 1.5}px !important; corner-top-left-shape: ${shape}; }`);
  return { shape, content, computed: shaped.computed, last: shaped.last?.status ?? null };
}
// F18 radius overlap: radii whose sums exceed the card's sides (CSS Backgrounds 3 section 5.5, kept by
// corner-shape in CSS Borders 4). The truth is Chromium's own hit test of the card's shaped border box at
// each corner of the content rect; the advisory verdict must agree with it.
async function runOverlap(shape: string, k: number) {
  const stage = document.querySelector<HTMLElement>('#stage')!; stage.replaceChildren();
  const host = document.createElement('div'); host.style.cssText = 'width:800px;height:500px'; stage.append(host);
  const sheet = document.createElement('style'); stage.append(sheet);
  const base = '[data-node-id="n"] { width: 220px !important; height: 90px !important; border-radius: 0 !important; } [data-node-id="n"] [data-card-field="title"] { white-space: nowrap; } [data-node-id="n"] * { pointer-events: none !important; }';
  sheet.textContent = base;
  const node = { id: 'n', position: { x: 40, y: 40 }, cardLook: { title: 'Fetch' } } as WorkflowCanvasNode;
  const reports: { status: string; content: { x: number; y: number; width: number; height: number } | null }[] = [];
  const canvas = createWorkflowCanvas(host, { nodes: [node], edges: [] }, { jumps: false, onNodeContentOverflow: r => reports.push({ status: r.status, content: r.contentBounds ? { ...r.contentBounds } : null }) });
  try {
    canvas.setViewport({ x: 0, y: 0, zoom: 1 });
    for (let i = 0; i < 6; i++) await frame();
    const content = reports.at(-1)?.content; if (!content) return { shape, k, error: 'no content bounds' };
    // Top-left radii scale with the content offset; the top-right corner takes the whole width, so the top side's
    // radius sum always exceeds 220px and every radius is reduced by the same factor.
    sheet.textContent = `${base} [data-node-id="n"] { border-top-left-radius: ${content.x * k}px ${content.y * k}px !important; border-top-right-radius: 220px 60px !important; corner-shape: ${shape}; }`;
    canvas.setViewport({ x: 0, y: 0, zoom: 0.5 }); for (let i = 0; i < 3; i++) await frame(); canvas.setViewport({ x: 0, y: 0, zoom: 1 });
    for (let i = 0; i < 6; i++) await frame();
    const card = host.querySelector<HTMLElement>('[data-node-id="n"]')!; const box = card.getBoundingClientRect();
    const corners = [[content.x, content.y], [content.x + content.width, content.y], [content.x, content.y + content.height], [content.x + content.width, content.y + content.height]];
    const inside = corners.map(([x, y]) => document.elementFromPoint(box.left + x!, box.top + y!) === card);
    return { shape, k, truth: inside.every(Boolean) ? 'fits' : 'overflow', inside, last: reports.at(-1)?.status ?? null, statuses: reports.map(r => r.status) };
  } finally { canvas.destroy(); }
}
async function run() {
  await document.fonts.ready;
  const out: unknown[] = [];
  for (const zoom of [1, 0.5]) for (const sizing of ['sheet', 'integer'] as const) { try { out.push(await runCase(zoom, sizing)); } catch (e) { out.push({ zoom, sizing, error: String(e) }); } }
  for (const shape of ['round', 'bevel', 'squircle', 'scoop', 'notch']) for (const k of [1.2, 2, 4, 8]) { try { out.push(await runOverlap(shape, k)); } catch (e) { out.push({ shape, k, error: String(e) }); } }
  for (const shape of ['round', 'bevel', 'superellipse(0.5)', 'notch', 'scoop']) { try { out.push(await runCorner(shape)); } catch (e) { out.push({ shape, error: String(e) }); } }
  return out;
}
void run().catch(error => ({ error: String(error) })).then(result => fetch('/result', { method: 'POST', body: JSON.stringify(result) }));
