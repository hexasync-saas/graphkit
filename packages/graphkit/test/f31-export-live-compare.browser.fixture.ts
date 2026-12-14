// F31 (CAP-4): export capture compared pixel by pixel with the live render, for nested CSS counter
// contexts, a custom web font and custom media queries. The runner screenshots each live box; the page
// rasterises the exported scene of the same box and counts differing pixels.
import { captureWorkflowScene } from '../src/scene-snapshot.js';
import { exportWorkflowPng, createBrowserPngRasterizer } from '../src/export-png.js';

const W = 260; const H = 160; const PAD = 24;
const sheet = document.createElement('style');
sheet.textContent = `
@font-face { font-family: WorkflowF31; src: url(/f31.woff2) format("woff2"); }
.case { position: absolute; width: ${W}px; height: ${H}px; background: #fff; color: #111; font: 16px/20px sans-serif; overflow: hidden; }
.case ol { counter-reset: item; list-style: none; margin: 0; padding: 0 0 0 14px; }
.case li { counter-increment: item; }
.case li::before { content: counters(item, ".") " "; font-weight: 700; }
.font { font-family: WorkflowF31, monospace; font-size: 30px; line-height: 40px; }
.m { color: rgb(0, 0, 200); font-size: 24px; }
@media (min-width: 500px) { .m { color: rgb(200, 0, 0); } .m::after { content: " wide"; } }
@media (max-width: 499px) { .m::after { content: " narrow"; } }
@media (orientation: landscape) and (min-resolution: 1dppx) { .m { text-decoration: underline; } }
`;
document.head.append(sheet);
const cases: Record<string, string> = {
  counters: '<ol><li>One<ol><li>Inner<ol><li>Deep</li><li>Deeper</li></ol></li><li>Inner two</li></ol></li><li>Two<ol><li>Again</li></ol></li></ol>',
  font: '<div class="font">Tiếng Việt Ag</div>',
  media: '<div class="m">Media</div><div class="m" style="font-size:16px">second</div>',
};
const elements: Record<string, HTMLElement> = {};
Object.entries(cases).forEach(([name, html], index) => {
  const element = document.createElement('div'); element.className = 'case'; element.style.left = `${20 + index * (W + 20)}px`; element.style.top = '20px'; element.innerHTML = html;
  document.body.append(element); elements[name] = element;
});
const decode = (blob: Blob) => createImageBitmap(blob);
const pixels = (bitmap: ImageBitmap, x: number, y: number) => { const canvas = new OffscreenCanvas(W, H); const context = canvas.getContext('2d')!; context.drawImage(bitmap, -x, -y); return context.getImageData(0, 0, W, H).data; };
Object.assign(window, { fixture: {
  async ready() { await document.fonts.load('30px WorkflowF31', 'Tiếng Việt Ag'); await document.fonts.ready; return [...document.fonts].some(face => face.family === 'WorkflowF31' && face.status === 'loaded'); },
  rects() { return Object.fromEntries(Object.entries(elements).map(([name, element]) => { const rect = element.getBoundingClientRect(); return [name, { x: rect.x, y: rect.y, width: rect.width, height: rect.height }]; })); },
  async compare(name: string, screenshot: string) {
    try {
      const capture = await captureWorkflowScene(elements[name]!, { bounds: { x: 0, y: 0, width: W, height: H } });
      const png = await exportWorkflowPng({ nodes: [], edges: [], theme: { background: '#fff', nodeFill: '#fff', nodeBorder: '#000', nodeText: '#000', edge: '#000', font: 'sans-serif' }, sceneSvg: capture.sceneSvg, extraBounds: [{ x: 0, y: 0, width: W, height: H }], fontFallback: capture.fontFallback }, { scale: 1, rasterize: createBrowserPngRasterizer(document) });
      const live = pixels(await decode(await (await fetch(`data:image/png;base64,${screenshot}`)).blob()), 0, 0);
      const exported = pixels(await decode(png), PAD, PAD);
      let differing = 0; let ink = 0;
      for (let index = 0; index < live.length; index += 4) {
        if (live[index]! < 128 || live[index + 2]! < 128) ink++;
        if (Math.max(Math.abs(live[index]! - exported[index]!), Math.abs(live[index + 1]! - exported[index + 1]!), Math.abs(live[index + 2]! - exported[index + 2]!)) > 64) differing++;
      }
      return { name, differing, ink, total: W * H, fontFallback: capture.fontFallback, embedded: capture.sceneSvg.includes('WorkflowF31') };
    } catch (error) { return { name, error: String(error) }; }
  },
} });
