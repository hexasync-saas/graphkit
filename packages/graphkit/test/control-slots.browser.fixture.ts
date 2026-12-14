import { createWorkflowCanvas } from '../src/canvas.js';
const host = document.querySelector<HTMLElement>('#host')!;
const canvas = createWorkflowCanvas(host, { nodes: [], edges: [] }, {
  controlsPolicy: { sourceDefaults: true, showZoomIn: false },
  viewerActions: { controlSlots: true, dockRenderer(_container, _context, slots) {
    for (const name of ['top', 'zoomIn', 'zoomOut', 'fitView', 'interactive'] as const) {
      const button = document.createElement('button'); button.textContent = `custom-${name}`; button.dataset.slotAction = name; slots![name].append(button);
    }
    return { update() {}, dispose() {} };
  } },
});
Object.assign(window, { fixture: {
  focus(name: string) { host.querySelector<HTMLButtonElement>(`[data-slot-action="${name}"]`)!.focus(); },
  read() { const active = document.activeElement as HTMLElement | null; return { slot: active?.dataset.slotAction, label: active?.getAttribute('aria-label'), rootFocused: active?.classList.contains('graphkit-canvas') ?? false, hostChoice: active?.id === 'host-choice' }; },
  redirectOnBlur() { const alternative = document.createElement('button'); alternative.id = 'host-choice'; document.body.append(alternative); host.querySelector<HTMLButtonElement>('[data-slot-action="zoomIn"]')!.addEventListener('blur', () => alternative.focus(), { once: true }); },
  order(sourceDefaults: boolean) { canvas.setControlsPolicy({ sourceDefaults }); },
  hideZoom() { canvas.setControlsPolicy({ showZoom: false }); },
  destroy() { canvas.destroy(); },
} });
document.querySelector('#result')!.textContent = 'ready';
