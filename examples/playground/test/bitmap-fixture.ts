import { createWorkflowCanvas, createWorkflowRendererRegistry } from '@beehexa/graphkit';

/** Isolated canvas in the browser regression: exercise the exported pixels, not the presence of markup. */
export function mountBitmapFixture() {
  const host = document.createElement('div');
  Object.assign(host.style, { width: '800px', height: '600px', position: 'fixed', left: '-10000px', top: '0' });
  document.body.append(host);
  const renderers = createWorkflowRendererRegistry((failure) => { throw failure.error; });
  renderers.register('node', 'bitmap', (container) => {
    const bitmap = document.createElement('canvas'); bitmap.width = 80; bitmap.height = 40;
    const context = bitmap.getContext('2d'); if (!context) throw new Error('2D context unavailable.');
    context.fillStyle = '#ff00ff'; context.fillRect(0, 0, bitmap.width, bitmap.height); container.append(bitmap);
    return { update() {}, dispose() { bitmap.remove(); } };
  });
  const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'bitmap', type: 'bitmap', label: 'Bitmap', position: { x: 10, y: 10 }, width: 140, height: 70 }], edges: [] }, { renderers });
  const bitmap = host.querySelector<HTMLCanvasElement>('[data-renderer-node] canvas');
  if (!bitmap) throw new Error('Custom bitmap was not mounted.');
  return {
    async countMagentaPixels() {
      const png = await canvas.exportPng(); const image = await createImageBitmap(png);
      try {
        const probe = document.createElement('canvas'); probe.width = image.width; probe.height = image.height;
        const context = probe.getContext('2d'); if (!context) throw new Error('2D context unavailable.');
        context.drawImage(image, 0, 0); const pixels = context.getImageData(0, 0, image.width, image.height).data; let count = 0;
        for (let index = 0; index < pixels.length; index += 4) if (pixels[index]! > 230 && pixels[index + 1]! < 20 && pixels[index + 2]! > 230 && pixels[index + 3]! > 0) count++;
        return count;
      } finally { image.close(); }
    },
    async taintedError(imageUrl: string) {
      const image = new Image(); image.src = imageUrl; await image.decode(); bitmap.getContext('2d')!.drawImage(image, 0, 0);
      try { await canvas.exportPng(); return 'Unexpected success'; } catch (error) { return error instanceof Error ? error.message : String(error); }
    },
    destroy() { canvas.destroy(); host.remove(); },
  };
}

/** Check actual exported edge pixels, including a jump hidden on the live canvas. */
export async function countExportedEdgePixels() {
  const host = document.createElement('div');
  Object.assign(host.style, { width: '1200px', height: '500px', position: 'fixed', left: '-10000px', top: '0' });
  document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: [
    { id: 'a', label: 'A', position: { x: 10, y: 40 }, width: 100, height: 50 },
    { id: 'b', label: 'B', position: { x: 360, y: 40 }, width: 100, height: 50 },
    { id: 'c', label: 'C', position: { x: 1000, y: 40 }, width: 100, height: 50 },
  ], edges: [
    { id: 'ordinary', source: 'a', target: 'b' },
    { id: 'main', source: 'b', target: 'c' },
    { id: 'jump', source: 'a', target: 'c' },
  ] });
  try {
    const ordinary = host.querySelector<SVGPathElement>('[data-edge-id="ordinary"]');
    const jump = host.querySelector<SVGPathElement>('[data-edge-id="jump"]');
    if (!ordinary || !jump) throw new Error('Edge fixture did not mount.');
    const jumpHidden = getComputedStyle(jump).display === 'none';
    ordinary.style.setProperty('--graphkit-edge', '#ff00ff'); ordinary.style.strokeWidth = '8px';
    jump.style.setProperty('--graphkit-edge', '#00ff00'); jump.style.strokeWidth = '8px';
    const png = await canvas.exportPng(); const image = await createImageBitmap(png);
    try {
      const probe = document.createElement('canvas'); probe.width = image.width; probe.height = image.height;
      const context = probe.getContext('2d'); if (!context) throw new Error('2D context unavailable.');
      context.drawImage(image, 0, 0); const pixels = context.getImageData(0, 0, image.width, image.height).data;
      let ordinaryPixels = 0; let jumpPixels = 0;
      for (let i = 0; i < pixels.length; i += 4) {
        if (pixels[i]! > 220 && pixels[i + 1]! < 40 && pixels[i + 2]! > 220 && pixels[i + 3]! > 0) ordinaryPixels++;
        if (pixels[i]! < 40 && pixels[i + 1]! > 220 && pixels[i + 2]! < 40 && pixels[i + 3]! > 0) jumpPixels++;
      }
      return { ordinaryPixels, jumpPixels, jumpHidden, jumpStillHidden: getComputedStyle(jump).display === 'none' };
    } finally { image.close(); }
  } finally { canvas.destroy(); host.remove(); }
}
