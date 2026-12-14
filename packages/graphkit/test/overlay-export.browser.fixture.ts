import { createWorkflowCanvas } from '../src/canvas.js';
const result = document.querySelector<HTMLElement>('#result')!;
void (async () => {
  try {
    const host = document.querySelector<HTMLElement>('#host')!; const canvas = createWorkflowCanvas(host, { nodes: [], edges: [] });
    let empty = false; try { await canvas.exportPng(); } catch (error) { empty = /empty/i.test(String(error)); }
    const overlay = canvas.createOverlayRenderer(); overlay.mount('host', 'empty', () => ({ update() {}, dispose() {} }), null, { bounds: { x: 6000, y: 6000, width: 180, height: 45 }, zIndex: 1 });
    let emptyOverlay = false; try { await canvas.exportPng(); } catch (error) { emptyOverlay = /empty/i.test(String(error)); }
    overlay.mount('host', 'hidden', container => { container.textContent = 'Hidden annotation'; return { update() {}, dispose() {} }; }, null, { bounds: { x: 9000, y: 9000, width: 180, height: 45 }, zIndex: 1, visible: false });
    overlay.mount('host', 'notice', container => { container.textContent = 'Visible host annotation'; return { update() {}, dispose() {} }; }, null, { bounds: { x: 100, y: 200, width: 180, height: 45 }, zIndex: 1 });
    let svg = ''; let error = ''; const before = host.innerHTML;
    try { await canvas.exportPng({ rasterize: async value => { svg = value; return new Blob(['png'], { type: 'image/png' }); } }); } catch (failure) { error = String(failure); }
    const unchanged = host.innerHTML === before; overlay.remove('host', 'notice');
    overlay.mount('host', 'vector', container => { container.innerHTML = '<svg width="60" height="30"><circle cx="15" cy="15" r="10"/></svg>'; return { update() {}, dispose() {} }; }, null, { bounds: { x: 100, y: 100, width: 60, height: 30 }, zIndex: 1 });
    let vector = ''; await canvas.exportPng({ rasterize: async value => { vector = value; return new Blob(['png'], { type: 'image/png' }); } }); overlay.remove('host', 'vector');
    overlay.mount('host', 'pseudo', container => { container.innerHTML = '<style>[data-export-pseudo]::before { content: "Pseudo text" }</style><div data-export-pseudo></div>'; return { update() {}, dispose() {} }; }, null, { bounds: { x: 100, y: 100, width: 100, height: 30 }, zIndex: 1 });
    let pseudo = ''; await canvas.exportPng({ rasterize: async value => { pseudo = value; return new Blob(['png'], { type: 'image/png' }); } });
    overlay.remove('host', 'pseudo');
    const extra: Record<string, boolean> = {};
    for (const [key, markup] of [
      ['outline', '<div style="width:40px;height:20px;outline:2px solid red"></div>'],
      ['foreign', '<svg width="60" height="30"><foreignObject width="60" height="30"><div xmlns="http://www.w3.org/1999/xhtml">Foreign text</div></foreignObject></svg>'],
      ['pseudoBorder', '<style>[data-pseudo-border]::before {content:"";display:block;width:20px;height:20px;border:2px solid red}</style><div data-pseudo-border></div>'],
    ]) {
      overlay.mount('host', key!, container => { container.innerHTML = markup!; return { update() {}, dispose() {} }; }, null, { bounds: { x: 100, y: 100, width: 100, height: 30 }, zIndex: 1 });
      try { await canvas.exportPng({ rasterize: async () => new Blob(['png'], { type: 'image/png' }) }); extra[key!] = true; } catch { extra[key!] = false; }
      overlay.remove('host', key!);
    }
    result.textContent = JSON.stringify({ extra, vector: vector.includes('<circle'), pseudo: pseudo.includes('Pseudo text'), empty, emptyOverlay, exported: svg.includes('Visible host annotation'), hiddenExported: [...new DOMParser().parseFromString(svg, 'image/svg+xml').querySelectorAll('[data-workflow-control-key]')].some(element => element.getAttribute('data-workflow-control-key') === 'hidden' && !element.hasAttribute('hidden') && !(element.getAttribute('style') ?? '').includes('display: none')),  viewBox: new DOMParser().parseFromString(svg, 'image/svg+xml').documentElement.getAttribute('viewBox'), error, unchanged }); canvas.destroy();
  } catch (error) { result.textContent = `error ${String(error)}`; }
})();
