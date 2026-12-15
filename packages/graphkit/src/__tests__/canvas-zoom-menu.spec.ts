// @vitest-environment jsdom
import { expect, it, vi } from 'vitest';
import { createWorkflowCanvas } from '../canvas.js';

it('connects the zoom menu to controlled viewport proposals and runtime policy', async () => {
  const host = document.createElement('div'); document.body.append(host); const request = vi.fn(() => 'defer' as const);
  const canvas = createWorkflowCanvas(host, { nodes: [], edges: [] }, { navigation: { controlled: true, request } });
  const root = host.querySelector<HTMLElement>('.graphkit-canvas')!; Object.defineProperties(root, { clientWidth: { value: 400 }, clientHeight: { value: 300 } }); root.classList.add('bh-motion-reduced');
  const trigger = host.querySelector<HTMLButtonElement>('[data-workflow-zoom-menu] [aria-haspopup=menu]')!;
  expect(trigger.textContent).toBe('100 %'); trigger.click();
  const preset = [...host.querySelectorAll<HTMLButtonElement>('[data-workflow-zoom-options] [role=menuitem]')].find(button => button.textContent === '150 %')!;
  preset.click(); await Promise.resolve(); expect(request).toHaveBeenCalled(); expect(canvas.getViewport().zoom).toBe(1); expect(trigger.textContent).toBe('100 %');
  canvas.setViewportPolicy({ minZoom: 1, maxZoom: 1.25 }); trigger.click(); expect(preset.disabled).toBe(true);
  canvas.setTexts({ zoomMenu: { zoomLevel: percent => `Thu phóng ${percent} %`, fit: 'Vừa khung' } });
  expect(trigger.getAttribute('aria-label')).toBe('Thu phóng 100 %'); expect(host.querySelector('[data-workflow-zoom-options][role=menu]')?.textContent).toContain('Vừa khung');
  canvas.setComposition({ controls: { visible: false } }); expect(trigger.isConnected).toBe(false); canvas.destroy(); host.remove();
});
