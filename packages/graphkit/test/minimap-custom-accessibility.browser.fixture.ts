import { createWorkflowMinimap, type WorkflowMinimapNodeFactory } from '../src/minimap.js';
const host = document.querySelector<HTMLElement>('#host')!; let minimap: ReturnType<typeof createWorkflowMinimap>; let root: HTMLElement; let button: HTMLElement | SVGElement; let outer: ShadowRoot | undefined; let svgMode = false;
(window as unknown as { mapA11y: unknown }).mapA11y = {
  init(mode: 'plain' | 'open' | 'closed' | 'svg') {
    svgMode = mode === 'svg';
    host.replaceChildren(); let target = host; outer = undefined;
    if (mode !== 'plain' && mode !== 'svg') { const wrapper = document.createElement('div'); host.append(wrapper); outer = wrapper.attachShadow({ mode }); target = document.createElement('div'); outer.append(target); }
    minimap = createWorkflowMinimap(target, { nodes: [{ id: 'custom', type: 'custom', position: { x: 0, y: 0 }, width: 100, height: 50 }, { id: 'builtin', position: { x: 200, y: 0 }, width: 100, height: 50 }], viewport: { x: 0, y: 0, zoom: 1 }, pane: { width: 100, height: 100 } }, { autoHide: false, onViewportChange() {} }); root = target.firstElementChild as HTMLElement;
    return { beforeHidden: root.querySelector('svg')!.getAttribute('aria-hidden') };
  },
  enable() { const factory: WorkflowMinimapNodeFactory = group => { if (svgMode) { group.setAttribute('role', 'button'); group.setAttribute('aria-label', 'Unique map action'); group.setAttribute('tabindex', '0'); button = group; return { update() {}, dispose() {} }; } const fo = document.createElementNS('http://www.w3.org/2000/svg', 'foreignObject'); fo.setAttribute('width', '100'); fo.setAttribute('height', '50'); const wrapper = document.createElement('div'); const inner = wrapper.attachShadow({ mode: 'closed' }); button = document.createElement('button'); button.textContent = 'Unique map action'; inner.append(button); fo.append(wrapper); group.append(fo); return { update() {}, dispose() {} }; }; minimap.setOptions({ nodeRenderers: { custom: factory } }); return { svgHidden: root.querySelector('svg')!.getAttribute('aria-hidden'), builtinHidden: root.querySelector('[data-minimap-node="builtin"]')!.getAttribute('aria-hidden') }; },
  focus() { button.focus(); return (outer?.activeElement ?? document.activeElement)?.tagName; },
  disable() { minimap.setOptions({ nodeRenderers: null }); return { rootFocused: (outer?.activeElement ?? document.activeElement) === root, svgHidden: root.querySelector('svg')!.getAttribute('aria-hidden') }; },
  destroy() { minimap.destroy(); },
};
