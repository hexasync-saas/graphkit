import { createWorkflowZoomMenu } from '../src/zoom-menu.js';

const trustedTabs: boolean[] = [];
document.addEventListener('keydown', event => { if (event.key === 'Tab') trustedTabs.push(event.isTrusted); }, true);
const instances = new Map<string, { outer: HTMLElement; shadow: ShadowRoot; outside: HTMLButtonElement; trigger: HTMLButtonElement; menu: ReturnType<typeof createWorkflowZoomMenu> }>();
for (const mode of ['open', 'closed'] as const) {
  const outer = document.createElement('div'); document.body.append(outer); const shadow = outer.attachShadow({ mode });
  const host = document.createElement('div'); const outside = document.createElement('button'); outside.textContent = 'Next control'; shadow.append(host, outside);
  const menu = createWorkflowZoomMenu(host, { zoom: 1, minZoom: .5, maxZoom: 2, onZoomTo() {}, onFit() {}, onError(error) { throw error; } });
  const trigger = host.querySelector<HTMLButtonElement>('[aria-haspopup=menu]')!; instances.set(mode, { outer, shadow, outside, trigger, menu });
}
Object.assign(window, { zoomTabTest: {
  trustedTabs() { return trustedTabs; },
  activeLabel(mode: string) { return instances.get(mode)!.shadow.activeElement?.textContent; },
  open(mode: string) { const item = instances.get(mode)!; item.trigger.click(); return item.shadow.activeElement?.getAttribute('role'); },
  state(mode: string) { const item = instances.get(mode)!; return { outside: item.shadow.activeElement === item.outside, trigger: item.shadow.activeElement === item.trigger, expanded: item.trigger.getAttribute('aria-expanded') }; },
  hostFocus(mode: string) { const item = instances.get(mode)!; item.outside.focus(); },
  openLocalized(mode: string) { const item = instances.get(mode)!; item.outer.lang = 'tr'; item.menu.update({ zoom: 1, minZoom: .5, maxZoom: 2, onZoomTo() {}, onFit() {}, onError(error) { throw error; }, texts: { fit: 'Işık' } }); item.trigger.click(); },
  updateDuringFocus(mode: string) { const item = instances.get(mode)!; const base = { zoom: 1, minZoom: .5, maxZoom: 2, onZoomTo() {}, onFit() {}, onError(error: unknown) { throw error; } }; item.trigger.addEventListener('focus', () => item.menu.update({ ...base, zoom: 1.5 }), { once: true }); item.menu.update({ ...base, zoom: 1.25, fallbackSurface: item.trigger.parentElement!.parentElement! }); return item.trigger.textContent; },
} });
