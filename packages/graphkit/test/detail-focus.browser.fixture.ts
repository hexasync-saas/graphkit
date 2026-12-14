import { createWorkflowDetailPanel } from '../src/detail-panel.js';
const host = document.querySelector<HTMLElement>('#host')!;
(window as unknown as { detailFocus: unknown }).detailFocus = {
  run(mode: 'visible' | 'fallback' | 'redirect' | 'close' | 'shadow-open' | 'shadow-closed' | 'shadow-closed-redirect') {
    host.replaceChildren(); const outside = document.createElement('button'); outside.textContent = 'Outside'; host.append(outside);
    let target = host; let shadow: ShadowRoot | undefined;
    if (mode.startsWith('shadow-')) { const wrapper = document.createElement('div'); host.append(wrapper); shadow = wrapper.attachShadow({ mode: mode === 'shadow-open' ? 'open' : 'closed' }); target = document.createElement('div'); shadow.append(target); }
    const panel = createWorkflowDetailPanel(target, { mount(container) {
      container.innerHTML = mode === 'fallback' ? '<button style="visibility:hidden">Hidden</button><div inert><button>Inert</button></div>' : mode.endsWith('redirect') || mode === 'close' ? '<button id="first">First</button><button id="second">Second</button>' : '<button style="visibility:hidden">Hidden</button><fieldset disabled><button tabindex="0">Disabled</button></fieldset><div inert><button>Inert</button></div><button id="visible">Visible</button>';
      return { update() {}, destroy() {} };
    } });
    panel.select('node'); outside.focus();
    const first = target.querySelector<HTMLButtonElement>('#first');
    if (mode.endsWith('redirect')) first!.addEventListener('focus', () => outside.focus(), { once: true });
    if (mode === 'close') first!.addEventListener('focus', () => panel.select(null), { once: true });
    const result = panel.focusContent(); const active = shadow?.activeElement ?? document.activeElement;
    const state = { result, activeId: active?.id ?? '', activeTag: active?.tagName, isPanel: active?.hasAttribute('data-workflow-detail-panel') ?? false, node: panel.getNode() };
    panel.destroy(); return state;
  },
};
