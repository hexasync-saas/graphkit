import { createWorkflowCanvas } from '../src/index.js';
const output = document.querySelector<HTMLElement>('#result')!;
const tick = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
void (async () => {
  const host = document.querySelector<HTMLElement>('#host')!;
  const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'A', position: { x: 20, y: 20 } }, { id: 'b', label: 'B', position: { x: 350, y: 20 } }], edges: [{ id: 'e', source: 'a', target: 'b', tone: 'blue', variant: 'failure', label: 'Fail' }] }, { jumps: false });
  try {
    await tick(); const mark = host.querySelector<SVGGElement>('[data-edge-failure="e"]')!; const edge = host.querySelector<SVGElement>('[data-edge-id="e"]')!; const circle = mark.querySelector('circle')!; const cross = mark.querySelector('path')!; const label = host.querySelector<SVGGraphicsElement>('[data-edge-label="e"]')!;
    const light = getComputedStyle(mark).stroke; document.documentElement.dataset.theme = 'dark'; await tick(); const dark = getComputedStyle(mark).stroke;
    const bounds = mark.getBoundingClientRect(), labelBounds = label.getBoundingClientRect(); let exported = ''; await canvas.exportPng({ rasterize: async svg => { exported = svg; return new Blob(['x'], {type:'image/png'}); } });
    const image = await createImageBitmap(await canvas.exportPng()); const board = document.createElement('canvas'); board.width = image.width; board.height = image.height; const ctx = board.getContext('2d')!; ctx.drawImage(image, 0, 0); image.close();
    const rgb = dark.match(/\d+/g)!.slice(0, 3).map(Number); const pixels = ctx.getImageData(0, 0, board.width, board.height).data; let dangerPixels = 0; for (let i = 0; i < pixels.length; i += 4) if (pixels[i] === rgb[0] && pixels[i + 1] === rgb[1] && pixels[i + 2] === rgb[2] && pixels[i + 3] === 255) dangerPixels++;
    output.textContent = JSON.stringify({tag: mark.tagName, circle: !!circle, cross: cross.getAttribute('d'), stroke: mark.getAttribute('stroke'), fill: circle.getAttribute('fill'), pointer: getComputedStyle(mark).pointerEvents, light, dark, edgeStroke: edge.getAttribute('stroke'), leftOfLabel: bounds.right < labelBounds.left, width: bounds.width, exported: exported.includes('data-edge-failure') && exported.includes('bh-color-icon-danger'), dangerPixels});
  } catch (error) { output.textContent = `error ${String(error)}`; } finally { canvas.destroy(); }
})();
