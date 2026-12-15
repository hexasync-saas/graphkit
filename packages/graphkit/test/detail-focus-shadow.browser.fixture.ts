import { createWorkflowDetailPanel } from '../src/detail-panel.js';
const host = document.querySelector<HTMLElement>('#host')!;
(window as unknown as { detailShadowFocus: unknown }).detailShadowFocus = {
  run(mode: 'inner' | 'slot' | 'inert-slot' | 'fallback-slot' | 'redirect' | 'focusable-host') {
    host.replaceChildren(); const outside = document.createElement('button'); outside.id = 'outside'; host.append(outside);
    let inner!: ShadowRoot; let custom!: HTMLElement;
    const panel = createWorkflowDetailPanel(host, { mount(container) {
      custom = document.createElement('div'); custom.id = 'custom';
      if (mode === 'focusable-host') custom.tabIndex = 0;
      custom.innerHTML = '<button id="late" slot="late">Late</button><button id="early" slot="early">Early</button><button id="unassigned" slot="none">Unassigned</button>';
      inner = custom.attachShadow({ mode: 'open' });
      inner.innerHTML = mode === 'inner' || mode === 'redirect' || mode === 'focusable-host' ? '<button id="inside">Inside</button><slot name="early"></slot>' : mode === 'fallback-slot' ? '<slot name="missing"><button id="fallback">Fallback</button></slot>' : `<slot name="early" ${mode === 'inert-slot' ? 'inert' : ''}></slot><slot name="late"></slot>`;
      container.append(custom); return { update() {}, destroy() {} };
    } });
    panel.select('node'); outside.focus(); if (mode === 'redirect') inner.querySelector<HTMLButtonElement>('#inside')!.addEventListener('focus', () => outside.focus(), { once: true });
    const result = panel.focusContent(); const active = inner.activeElement ?? document.activeElement;
    const state = { result, id: active?.id ?? '', tag: active?.tagName }; panel.destroy(); return state;
  },
};
