import { createWorkflowCanvas } from '../src/canvas.js';

const host = document.querySelector<HTMLElement>('#host')!;
const canvas = createWorkflowCanvas(host, { nodes: [], edges: [] });
canvas.setViewport({ x: 0, y: 0, zoom: .5 });
Object.assign(window, {
  fixture: {
    replaceSession() {
      let started = false;
      canvas.on('viewport', event => {
        if (event.type !== 'start' || started) return;
        started = true;
        canvas.animateViewport({ x: 500, y: 30, zoom: 1 }, { duration: location.search.includes('instant') ? 0 : 80 })
          .then(outcome => { (window as any).replacement = outcome; });
      });
    },
    read() { return { viewport: canvas.getViewport() }; },
    destroy() { canvas.destroy(); },
  },
});
document.querySelector('#result')!.textContent = 'ready';
