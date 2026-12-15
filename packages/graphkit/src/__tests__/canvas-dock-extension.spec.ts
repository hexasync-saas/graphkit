// @vitest-environment jsdom
import { expect, it, vi } from 'vitest';
import { createWorkflowCanvas } from '../canvas.js';

it('extends the existing canvas dock and supports runtime removal', () => {
  const host = document.createElement('div'); document.body.append(host); const dispose = vi.fn(); const update = vi.fn();
  const canvas = createWorkflowCanvas(host, { nodes: [], edges: [] }, { viewerActions: { dockRenderer(slot) { const button = document.createElement('button'); button.textContent = 'Custom action'; slot.append(button); return { update, dispose }; } } });
  try {
    expect(host.querySelector('[data-workflow-dock-extension] button')?.textContent).toBe('Custom action'); canvas.setViewerState({ layoutPending: true }); expect(update).toHaveBeenLastCalledWith({ fullscreenActive: false, layoutPending: true });
    canvas.setDockRenderer(null); expect(host.querySelector('[data-workflow-dock-extension]')).toBeNull(); expect(dispose).toHaveBeenCalledOnce();
  } finally { canvas.destroy(); host.remove(); }
});

it('places host control slots in source order, supports runtime order changes and keeps focus', () => {
  const host = document.createElement('div'); document.body.append(host); const dispose = vi.fn();
  const canvas = createWorkflowCanvas(host, { nodes: [], edges: [] }, { controlsPolicy: { sourceDefaults: true, showZoomIn: false }, viewerActions: { controlSlots: true, dockRenderer(_slot, _context, slots) {
    for (const name of ['top', 'zoomIn', 'zoomOut', 'fitView', 'interactive'] as const) { const button = document.createElement('button'); button.textContent = `custom-${name}`; slots![name].append(button); }
    return { update() {}, dispose };
  } } });
  try {
    const slot = (name: string) => host.querySelector<HTMLElement>(`[data-workflow-dock-control-slot=${name}]`)!;
    const zoomIn = host.querySelector<HTMLButtonElement>('button[aria-label="Zoom in"]')!, zoomOut = host.querySelector<HTMLButtonElement>('button[aria-label="Zoom out"]')!, fit = host.querySelector<HTMLButtonElement>('button[aria-label="Fit view"]')!, interactive = host.querySelector<HTMLButtonElement>('[data-workflow-interactive-control]')!;
    const precedes = (a: Element, b: Element) => !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
    expect(zoomIn.hidden).toBe(true);
    expect(precedes(slot('top'), slot('zoomIn')) && precedes(slot('zoomIn'), zoomIn) && precedes(zoomIn, slot('zoomOut')) && precedes(slot('zoomOut'), zoomOut) && precedes(zoomOut, slot('fitView')) && precedes(slot('fitView'), fit) && precedes(fit, slot('interactive')) && precedes(slot('interactive'), interactive)).toBe(true);
    const focus = slot('zoomIn').querySelector<HTMLButtonElement>('button')!; focus.focus();
    canvas.setControlsPolicy({ sourceDefaults: false }); expect(precedes(zoomOut, slot('zoomIn'))).toBe(true); expect(document.activeElement).toBe(focus);
    canvas.setControlsPolicy({ sourceDefaults: true }); expect(precedes(slot('zoomIn'), zoomOut)).toBe(true); expect(document.activeElement).toBe(focus);
    canvas.setControlsPolicy({ showZoom: false }); expect(slot('zoomIn').style.display).toBe('none'); expect(slot('top').style.display).toBe('contents');
    canvas.setDockRenderer(null); expect(dispose).toHaveBeenCalledOnce(); expect(host.querySelector('[data-workflow-dock-control-slot]')).toBeNull();
  } finally { canvas.destroy(); host.remove(); }
});

it('lets host slot actions follow controlled viewport proposals', () => {
  const host = document.createElement('div'); document.body.append(host); const request = vi.fn(() => 'defer' as const);
  let canvas: ReturnType<typeof createWorkflowCanvas>;
  canvas = createWorkflowCanvas(host, { nodes: [], edges: [] }, { navigation: { controlled: true, request }, controlsPolicy: { sourceDefaults: true, showZoomIn: false }, viewerActions: { controlSlots: true, dockRenderer(_slot, _context, slots) {
    const button = document.createElement('button'); button.textContent = 'Host zoom'; button.addEventListener('click', () => canvas.zoomTo(1.5)); slots!.zoomIn.append(button); return { update() {}, dispose() {} };
  } } });
  try { host.querySelector<HTMLButtonElement>('[data-workflow-dock-control-slot=zoomIn] button')!.click(); expect(request).toHaveBeenCalled(); expect(canvas.getViewport().zoom).toBe(1); }
  finally { canvas.destroy(); host.remove(); }
});

it('finishes ordering when a slotted custom element reapplies the policy during a move', () => {
  const host = document.createElement('div'); document.body.append(host); let armed = false;
  let canvas: ReturnType<typeof createWorkflowCanvas>;
  const tag = `workflow-order-${Math.random().toString(36).slice(2)}`;
  customElements.define(tag, class extends HTMLElement { connectedCallback() { if (armed) { armed = false; canvas.setControlsPolicy({ sourceDefaults: true }); } } });
  canvas = createWorkflowCanvas(host, { nodes: [], edges: [] }, { viewerActions: { controlSlots: true, dockRenderer(_slot, _context, slots) { slots!.top.append(document.createElement(tag)); return { update() {}, dispose() {} }; } } });
  try {
    armed = true; canvas.setControlsPolicy({ sourceDefaults: true });
    const top = host.querySelector('[data-workflow-dock-control-slot=top]')!, zoomIn = host.querySelector<HTMLButtonElement>('button[aria-label="Zoom in"]')!, zoomOut = host.querySelector<HTMLButtonElement>('button[aria-label="Zoom out"]')!, interactive = host.querySelector<HTMLButtonElement>('[data-workflow-interactive-control]')!, fit = host.querySelector<HTMLButtonElement>('button[aria-label="Fit view"]')!;
    expect(armed).toBe(false); expect(!!(top.compareDocumentPosition(zoomIn) & Node.DOCUMENT_POSITION_FOLLOWING)).toBe(true);
    expect(!!(zoomIn.compareDocumentPosition(zoomOut) & Node.DOCUMENT_POSITION_FOLLOWING)).toBe(true); expect(!!(fit.compareDocumentPosition(interactive) & Node.DOCUMENT_POSITION_FOLLOWING)).toBe(true);
  } finally { canvas.destroy(); host.remove(); }
});
