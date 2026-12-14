// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { applyWorkflowControlsPolicy, resolveWorkflowControlsPolicy } from '../controls-policy.js';

describe('canvas controls policy', () => {
  it.each(['open', 'closed'] as const)('moves focus from hidden or disabled controls in a %s shadow root', mode => {
    const host = document.createElement('div'); document.body.append(host);
    const shadow = host.attachShadow({ mode });
    const container = document.createElement('div'); const focusFallback = document.createElement('button');
    const [zoomIn, zoomOut, fitView, interactive] = Array.from({ length: 4 }, () => document.createElement('button'));
    container.append(zoomIn!, zoomOut!, fitView!, interactive!); shadow.append(focusFallback, container);
    const elements = { container, focusFallback, zoomIn: zoomIn!, zoomOut: zoomOut!, fitView: fitView!, interactive: interactive! };
    const state = { zoom: 1, minZoom: 0.5, maxZoom: 2, nodesDraggable: true, nodesConnectable: false, elementsSelectable: false };
    try {
      zoomIn!.focus(); expect(shadow.activeElement).toBe(zoomIn);
      applyWorkflowControlsPolicy(elements, resolveWorkflowControlsPolicy({ showZoom: false }), state);
      expect(zoomIn!.hidden).toBe(true); expect(shadow.activeElement).toBe(focusFallback);
      applyWorkflowControlsPolicy(elements, resolveWorkflowControlsPolicy({ disableZoomAtBounds: true }), state);
      zoomIn!.focus(); expect(shadow.activeElement).toBe(zoomIn);
      applyWorkflowControlsPolicy(elements, resolveWorkflowControlsPolicy({ disableZoomAtBounds: true }), { ...state, zoom: 2 });
      expect(zoomIn!.disabled).toBe(true); expect(shadow.activeElement).toBe(focusFallback);
    } finally { host.remove(); }
  });
  it.each(['open', 'closed'] as const)('preserves focus chosen by the host while hiding a control in a %s shadow root', mode => {
    const host = document.createElement('div'); document.body.append(host); const shadow = host.attachShadow({ mode });
    const container = document.createElement('div'); const focusFallback = document.createElement('button'); const hostChoice = document.createElement('button');
    const [zoomIn, zoomOut, fitView, interactive] = Array.from({ length: 4 }, () => document.createElement('button'));
    container.append(zoomIn!, zoomOut!, fitView!, interactive!); shadow.append(focusFallback, hostChoice, container);
    const elements = { container, focusFallback, zoomIn: zoomIn!, zoomOut: zoomOut!, fitView: fitView!, interactive: interactive! };
    const state = { zoom: 1, minZoom: 0.5, maxZoom: 2, nodesDraggable: true, nodesConnectable: false, elementsSelectable: false };
    try {
      zoomIn!.focus();
      const hidden = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'hidden')!;
      Object.defineProperty(zoomIn!, 'hidden', { configurable: true, get() { return hidden.get!.call(this); }, set(value: boolean) { hidden.set!.call(this, value); if (value) hostChoice.focus(); } });
      applyWorkflowControlsPolicy(elements, resolveWorkflowControlsPolicy({ showZoom: false }), state);
      expect(shadow.activeElement).toBe(hostChoice);
    } finally { host.remove(); }
  });
  it('retains existing defaults and offers source defaults explicitly', () => {
    expect(resolveWorkflowControlsPolicy()).toEqual({ showZoom: true, showFitView: true, showInteractive: false, disableZoomAtBounds: false, orientation: 'horizontal' });
    expect(resolveWorkflowControlsPolicy({}, true)).toEqual({ showZoom: true, showFitView: true, showInteractive: true, disableZoomAtBounds: true, orientation: 'vertical' });
    expect(() => resolveWorkflowControlsPolicy({ orientation: 'diagonal' as never })).toThrow(/policy/);
    expect(() => resolveWorkflowControlsPolicy({ showZoomIn: 'yes' as never })).toThrow(/policy/);
  });
  it('allows independent zoom actions while the shared showZoom setting remains authoritative', () => {
    const container = document.createElement('div'); const focusFallback = document.createElement('button');
    const [zoomIn, zoomOut, fitView, interactive] = Array.from({ length: 4 }, () => document.createElement('button'));
    container.append(zoomIn!, zoomOut!, fitView!, interactive!); document.body.append(focusFallback, container);
    const elements = { container, focusFallback, zoomIn: zoomIn!, zoomOut: zoomOut!, fitView: fitView!, interactive: interactive! };
    const state = { zoom: 1, minZoom: .5, maxZoom: 2, nodesDraggable: true, nodesConnectable: true, elementsSelectable: true };
    try {
      zoomIn!.focus(); applyWorkflowControlsPolicy(elements, resolveWorkflowControlsPolicy({ showZoomIn: false }), state);
      expect(zoomIn!.hidden).toBe(true); expect(zoomOut!.hidden).toBe(false); expect(document.activeElement).toBe(focusFallback);
      applyWorkflowControlsPolicy(elements, resolveWorkflowControlsPolicy({ showZoomOut: false }), state);
      expect(zoomIn!.hidden).toBe(false); expect(zoomOut!.hidden).toBe(true);
      applyWorkflowControlsPolicy(elements, resolveWorkflowControlsPolicy({ showZoom: false, showZoomIn: true, showZoomOut: true }), state);
      expect(zoomIn!.hidden).toBe(true); expect(zoomOut!.hidden).toBe(true);
      applyWorkflowControlsPolicy(elements, resolveWorkflowControlsPolicy({ showZoom: true }), state);
      expect(zoomIn!.hidden).toBe(false); expect(zoomOut!.hidden).toBe(false);
    } finally { container.remove(); focusFallback.remove(); }
  });
  it('updates visibility, orientation, bounds and mixed interaction without replacing controls', () => {
    const container = document.createElement('div'); const focusFallback = document.createElement('div'); focusFallback.tabIndex = 0;
    const [zoomIn, zoomOut, fitView, interactive, custom] = Array.from({ length: 5 }, () => document.createElement('button'));
    container.append(zoomIn!, zoomOut!, fitView!, interactive!, custom!); document.body.append(focusFallback, container);
    const elements = { container, focusFallback, zoomIn: zoomIn!, zoomOut: zoomOut!, fitView: fitView!, interactive: interactive! };
    const state = { zoom: 2, minZoom: 0.5, maxZoom: 2, nodesDraggable: false, nodesConnectable: true, elementsSelectable: false };
    zoomIn!.focus(); applyWorkflowControlsPolicy(elements, resolveWorkflowControlsPolicy({}, true), state, { zoomIn: 'Phóng to' });
    expect(document.activeElement).toBe(focusFallback); expect(zoomIn!.disabled).toBe(true); expect(zoomOut!.disabled).toBe(false);
    expect(zoomIn!.title).toBe('Phóng to'); expect(zoomIn!.getAttribute('aria-label')).toBe('Phóng to');
    expect(container.style.flexDirection).toBe('column'); expect(interactive!.getAttribute('aria-pressed')).toBe('true');
    interactive!.focus(); applyWorkflowControlsPolicy(elements, resolveWorkflowControlsPolicy({ showZoom: false, showFitView: false }), { ...state, zoom: 0.5, nodesConnectable: false });
    expect(document.activeElement).toBe(focusFallback); expect(zoomIn!.hidden && zoomOut!.hidden && fitView!.hidden && interactive!.hidden).toBe(true);
    expect(custom!.hidden).toBe(false); expect(interactive!.getAttribute('aria-pressed')).toBe('false'); expect(zoomOut!.disabled).toBe(false);
    expect(() => applyWorkflowControlsPolicy(elements, resolveWorkflowControlsPolicy(), { ...state, minZoom: 0 })).toThrow(/state/);
    container.remove(); focusFallback.remove();
  });
  it('preserves a newer policy applied reentrantly by the focus fallback', () => {
    const container = document.createElement('div'); const focusFallback = document.createElement('button');
    const [zoomIn, zoomOut, fitView, interactive] = Array.from({ length: 4 }, () => document.createElement('button'));
    container.append(zoomIn!, zoomOut!, fitView!, interactive!); document.body.append(focusFallback, container);
    const elements = { container, focusFallback, zoomIn: zoomIn!, zoomOut: zoomOut!, fitView: fitView!, interactive: interactive! };
    const state = { zoom: 1, minZoom: 0.5, maxZoom: 2, nodesDraggable: true, nodesConnectable: false, elementsSelectable: false };
    focusFallback.addEventListener('focus', () => applyWorkflowControlsPolicy(elements, resolveWorkflowControlsPolicy({ orientation: 'vertical', showInteractive: true }), state, { zoomIn: 'New' }), { once: true });
    zoomIn!.focus(); applyWorkflowControlsPolicy(elements, resolveWorkflowControlsPolicy({ showZoom: false }), state, { zoomIn: 'Old' });
    expect(container.style.flexDirection).toBe('column'); expect(zoomIn!.hidden).toBe(false); expect(zoomIn!.title).toBe('New');
    container.remove(); focusFallback.remove();
  });
});
