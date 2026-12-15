import { createWorkflowCanvas } from '../src/canvas.js';
const result = document.querySelector<HTMLElement>('#result')!;
void (async () => {
  try {
    const host = document.querySelector<HTMLElement>('#host')!;
    const original = { id: 'a', label: 'Old label', position: { x: 0, y: 0 }, width: 100, height: 70 };
    const canvas = createWorkflowCanvas(host, { nodes: [original], edges: [] });
    const root = host.querySelector<HTMLElement>('.graphkit-canvas')!; root.style.background = 'rgb(11, 22, 33)';
    const image = document.createElement('img'); image.src = 'https://example.invalid/logo.png'; host.querySelector('[data-node-id=a]')!.append(image);
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const exportWithMutation = async (mutate: () => void) => {
      let svg = ''; let started!: () => void; const ready = new Promise<void>(resolve => { started = resolve; });
      let finish!: (value: string) => void; const pendingImage = new Promise<string>(resolve => { finish = resolve; });
      const exportPromise = canvas.exportPng({ resolveImage: () => { started(); return pendingImage; }, rasterize: async value => { svg = value; return new Blob(['png'], { type: 'image/png' }); } });
      await ready; mutate(); finish('data:image/png;base64,QUJD'); let rejected = false; try { await exportPromise; } catch { rejected = true; }
      return { svg, rejected };
    };
    const theme = await exportWithMutation(() => { root.style.background = 'rgb(99, 88, 77)'; });
    root.style.background = 'rgb(11, 22, 33)';
    const changed = await exportWithMutation(() => { canvas.setGraph({ nodes: [{ ...original, label: 'New label' }], edges: [] }); });
    result.textContent = JSON.stringify({ themeRejected: theme.rejected, oldBackground: theme.svg.includes('rgb(11, 22, 33)'), newBackground: theme.svg.includes('rgb(99, 88, 77)'), graphRejected: changed.rejected, oldLabel: changed.svg.includes('Old label'), newLabel: changed.svg.includes('New label') }); canvas.destroy();
  } catch (error) { result.textContent = `error ${String(error)}`; }
})();
