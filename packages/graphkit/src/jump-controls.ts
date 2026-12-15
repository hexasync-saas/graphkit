import { groupJumpLinks, type JumpEdge } from './jump-links.js';
import { normalizeWorkflowEdgeSemantics, resolveWorkflowEdgePresentation, type WorkflowEdgeExecution, type WorkflowEdgePresentationOptions } from './edge-presentation.js';

export interface WorkflowJumpEdge extends JumpEdge { familyLabel?: string; tone?: string; possible?: boolean; certainty?: string; context?: boolean; execution?: WorkflowEdgeExecution; selected?: boolean; traced?: boolean; active?: boolean; data?: unknown }

export interface JumpControlTexts {
  jump: (target: string, label?: string, failure?: boolean) => string;
  /** The other node as its chip shows it. Defaults to its ID. */
  chip?: (node: string) => string;
  numbered: (name: string, index: number, total: number) => string;
  incoming: (count: number, node: string) => string;
  back: string;
  fit: string;
  navigation: string;
  more: (count: number, node: string) => string;
  describe: (edge: Readonly<WorkflowJumpEdge>, direction: 'incoming' | 'outgoing') => string;
}

export interface JumpControlOptions {
  nodeId: string;
  /** Directly shown outgoing chips; other links remain reachable in overflow. Defaults to two. */
  maxChips?: number;
  edges: readonly WorkflowJumpEdge[];
  jumps: ReadonlySet<string>;
  /** Reuse groupJumpLinks once across nodes; recompute when edges or the jump set changes. */
  groups?: { incoming: ReadonlyMap<string, readonly JumpEdge[]>; outgoing: ReadonlyMap<string, readonly JumpEdge[]> };
  onJump: (nodeId: string, edgeId: string) => void;
  onBack?: () => void;
  onFit?: () => void;
  onReveal?: (nodeId: string | null) => void;
  /** Canvas-owned positioning data, omitted for standalone hosts. */
  getListPlacement?: () => { x: number; y: number; zoom: number; canvas: HTMLElement; scene: SVGSVGElement } | undefined;
  /** Return false if the host cannot open this list (for example, selection is uncommitted). */
  onOpenList?: (kind: 'outgoing' | 'incoming') => boolean | void;
  texts?: Partial<JumpControlTexts>;
  edgePresentation?: WorkflowEdgePresentationOptions;
  /** Transient emphasized node; changes do not affect graph state. */
  emphasizedNode?: string | null;
}

export interface JumpControls {
  update(options: JumpControlOptions): void;
  closeLists(): void;
  /** Reposition an open list after the canvas viewport or size changes. */
  reposition?(): void;
  /** Update an existing edge swatch without replacing its button. */
  setEdgeActive?(edgeId: string, active: boolean): void;
  destroy(): void;
}

const defaults: JumpControlTexts = {
  jump: (target, label, failure) => `Jump to ${target}${label ? ` [${label}]` : ''}${failure ? ' (failure)' : ''}`,
  numbered: (name, index, total) => `${name} (${index} of ${total})`,
  incoming: (count, node) => `${count} ${count === 1 ? 'jump' : 'jumps'} to ${node}`,
  back: 'Back',
  fit: 'Fit view',
  navigation: 'Workflow navigation',
  more: (count, node) => `${count} more ${count === 1 ? 'jump' : 'jumps'} from ${node}`,
  describe: (edge, direction) => [direction === 'incoming' ? 'incoming' : 'outgoing', edge.familyLabel ? `family ${edge.familyLabel}` : edge.tone ? `family ${edge.tone}` : '', edge.possible ? 'possible' : '', edge.context ? 'context' : '', edge.execution ? `run ${edge.execution}` : ''].filter(Boolean).join(', '),
};

// One stylesheet per shared parent, rather than a media listener or stylesheet per node.
const jumpStyles = new WeakMap<Node, { style: HTMLStyleElement; users: number }>();
function acquireJumpStyles(host: HTMLElement): () => void {
  const parent = host.parentNode ?? host; let entry = jumpStyles.get(parent);
  if (!entry) {
    const style = host.ownerDocument.createElement('style'); style.dataset.workflowJumpStyle = '';
    style.textContent = '.graphkit-jump-controls button{box-sizing:border-box;min-width:var(--bh-size-target-minimum,1.5rem);min-height:var(--bh-size-target-minimum,1.5rem)}.graphkit-jump-controls button:focus-visible{outline:var(--graphkit-contrast-focus-width,var(--bh-border-width-focused)) solid var(--bh-color-border-focus);outline-offset:var(--bh-state-focus-offset)}@media(any-pointer:coarse){.graphkit-jump-controls button{min-width:max(44px,var(--bh-size-target-touch,2.75rem));min-height:max(44px,var(--bh-size-target-touch,2.75rem))}}';
    style.textContent += '.graphkit-jump-controls{position:relative}.graphkit-jump-controls [data-jump-list]{position:absolute;inset-block-start:calc(100% + var(--bh-space-050));inset-inline-end:0;z-index:1;box-sizing:border-box;width:240px;max-width:100vw;max-height:256px;overflow:auto;padding:var(--bh-space-overlay);background:var(--graphkit-list-bg,var(--bh-color-surface-overlay));color:var(--graphkit-list-fg,var(--bh-color-text));border:var(--bh-border-width-default) solid var(--graphkit-list-border,var(--bh-color-border));border-radius:var(--bh-radius-overlay);box-shadow:var(--graphkit-chrome-shadow,var(--bh-elevation-shadow-overlay))}.graphkit-jump-controls [data-jump-list] button{display:flex;width:100%;text-align:start;background:transparent;border:0;border-radius:var(--bh-radius-item)}.graphkit-jump-controls [data-jump-list] button:hover{background:var(--graphkit-list-hover,var(--bh-color-surface-overlay-hover))}';
    parent.appendChild(style); entry = { style, users: 0 }; jumpStyles.set(parent, entry);
  }
  entry.users++; const owned = entry; let released = false;
  return () => { if (released) return; released = true; if (--owned.users === 0) { owned.style.remove(); jumpStyles.delete(parent); } };
}

/** Mount a node's jump controls into a host. Every link remains available; no list is truncated. */
export function createJumpControls(host: HTMLElement, initial: JumpControlOptions): JumpControls {
  const validate = (value: JumpControlOptions) => { if (value.maxChips !== undefined && typeof value.maxChips !== 'number') throw new TypeError('Invalid jump chip count.'); };
  validate(initial);
  const doc = host.ownerDocument;
  const root = doc.createElement('div');
  root.className = 'graphkit-jump-controls';
  root.setAttribute('role', 'group');
  root.setAttribute('aria-label', initial.texts?.navigation ?? defaults.navigation);
  root.tabIndex = -1;
  Object.assign(root.style, { display: 'flex', flexWrap: 'wrap', gap: 'var(--bh-space-050)' });
  let options = initial;
  let destroyed = false;
  let disposing = false;
  let revealed = false;
  let pointerInside = false;
  let focusInside = false;
  let rendering = 0;
  let revision = 0;
  let swatches = new Map<string, ((active: boolean) => void)[]>();
  const activeElement = (): Element | null => { const tree = root.getRootNode(); return tree.nodeType === 11 && 'activeElement' in tree ? (tree as ShadowRoot).activeElement : doc.activeElement; };
  const setReveal = (next: boolean) => {
    if (revealed === next) return;
    revealed = next;
    options.onReveal?.(next ? options.nodeId : null);
  };
  const setListOpen = (kind: 'outgoing' | 'incoming', open: boolean) => {
    const trigger = root.querySelector<HTMLButtonElement>(kind === 'outgoing' ? '[data-jump-overflow]' : '[data-jump-counter]');
    const list = root.querySelector<HTMLElement>(`[data-jump-list="${kind}"]`);
    if (!trigger || !list) return;
    if (!open && list.contains(activeElement())) trigger.focus({ preventScroll: true });
    list.hidden = !open; trigger.setAttribute('aria-expanded', String(open)); if (open) reposition();
  };
  function reposition() {
    if (destroyed || disposing) return;
    const list = root.querySelector<HTMLElement>('[data-jump-list]:not([hidden])');
    const placement = list && options.getListPlacement?.();
    if (!list || !placement || destroyed || disposing || !root.contains(list)) return;
    const { canvas, scene, zoom } = placement;
    if (!(canvas.clientWidth > 0 && canvas.clientHeight > 0 && zoom > 0)) return;
    list.style.maxWidth = `${canvas.clientWidth}px`; list.style.maxHeight = `${Math.min(256, canvas.clientHeight)}px`;
    const view = doc.defaultView!; const listStyle = view.getComputedStyle(list); const width = parseFloat(listStyle.width), height = parseFloat(listStyle.height);
    const groupStyle = view.getComputedStyle(root); const groupWidth = parseFloat(groupStyle.width), groupHeight = parseFloat(groupStyle.height);
    const spacing = Number.parseFloat(groupStyle.rowGap); const gap = Number.isFinite(spacing) ? spacing : 4;
    if (![width, height, groupWidth, groupHeight, placement.x, placement.y].every(Number.isFinite)) return;
    const x0 = placement.x - canvas.scrollLeft, y0 = placement.y - canvas.scrollTop;
    const clamp = (n: number, max: number) => Math.max(0, Math.min(n, Math.max(0, max)));
    const rtl = groupStyle.direction === 'rtl';
    const xs = rtl ? [0, groupWidth - width] : [groupWidth - width, 0];
    const ys = [groupHeight + gap, -height - gap];
    let matrix = scene.getScreenCTM();
    for (let element: Element | null = canvas; matrix && element; element = element.parentElement) {
      const style = view.getComputedStyle(element);
      if (style.perspective !== 'none' || (style.transform !== 'none' && (typeof view.DOMMatrix !== 'function' || !new view.DOMMatrix(style.transform).is2D))) matrix = null;
    }
    const rect = list.getBoundingClientRect();
    const currentLeft = Number.parseFloat(listStyle.left), currentTop = Number.parseFloat(listStyle.top);
    const measurable = matrix && [matrix.a, matrix.b, matrix.c, matrix.d, rect.left, rect.top, currentLeft, currentTop].every(Number.isFinite);
    const obstacles: DOMRect[] = [];
    if (measurable) for (const item of canvas.children) {
      if (!(item instanceof view.HTMLElement) || item.hasAttribute('data-workflow-scene') || item.hidden || view.getComputedStyle(item).visibility !== 'visible') continue;
      const bounds = item.getBoundingClientRect(); if (bounds.width > 0 && bounds.height > 0) obstacles.push(bounds);
    }
    let best: { left: number; top: number; overlap: number } | undefined;
    for (const y of ys) for (const x of xs) {
      const left = clamp(x0 + x, canvas.clientWidth - width) - x0, top = clamp(y0 + y, canvas.clientHeight - height) - y0;
      let overlap = 0;
      if (measurable && matrix) { const dx = left - currentLeft, dy = top - currentTop; const sx = (matrix.a * dx + matrix.c * dy) / zoom, sy = (matrix.b * dx + matrix.d * dy) / zoom;
        for (const obstacle of obstacles) overlap += Math.max(0, Math.min(rect.right + sx, obstacle.right) - Math.max(rect.left + sx, obstacle.left)) * Math.max(0, Math.min(rect.bottom + sy, obstacle.bottom) - Math.max(rect.top + sy, obstacle.top));
      }
      if (!best || overlap < best.overlap) best = { left, top, overlap };
    }
    if (best) { list.style.inset = 'auto'; list.style.left = `${best.left}px`; list.style.top = `${best.top}px`; }
  }
  const closeLists = () => { setListOpen('outgoing', false); setListOpen('incoming', false); };
  const toggleList = (kind: 'outgoing' | 'incoming') => {
    if (destroyed || disposing) return;
    const trigger = root.querySelector<HTMLButtonElement>(kind === 'outgoing' ? '[data-jump-overflow]' : '[data-jump-counter]');
    if (!trigger) return;
    if (trigger.getAttribute('aria-expanded') === 'true') { setListOpen(kind, false); return; }
    const id = options.nodeId;
    if (options.onOpenList?.(kind) === false || destroyed || options.nodeId !== id) return;
    setListOpen(kind === 'outgoing' ? 'incoming' : 'outgoing', false);
    setListOpen(kind, true);
  };
  const makeButton = (name: string, visible: string) => {
    const button = doc.createElement('button');
    button.type = 'button';
    button.textContent = visible;
    button.setAttribute('aria-label', name);
    button.title = name;
    Object.assign(button.style, {
      color: 'var(--bh-diagram-node-title)', background: 'var(--bh-diagram-node-fill)',
      border: 'var(--bh-border-width-default) solid var(--bh-diagram-node-border)',
      borderRadius: 'var(--bh-radius-100)', padding: 'var(--bh-space-050) var(--bh-space-100)',
    });
    return button;
  };
  const render = (preserve = false) => {
    const frame = revision; const current = activeElement(); const active = preserve && root.contains(current) ? current as HTMLElement : null;
    const focus = active ? { edge: active.dataset.jump, direction: active.dataset.jumpDirection, overflow: active.hasAttribute('data-jump-overflow'), counter: active.hasAttribute('data-jump-counter'), back: active.hasAttribute('data-jump-back'), fit: active.hasAttribute('data-jump-fit') } : null;
    const overflowOpen = preserve && root.querySelector('[data-jump-overflow]')?.getAttribute('aria-expanded') === 'true';
    const incomingOpen = preserve && root.querySelector('[data-jump-counter]')?.getAttribute('aria-expanded') === 'true';
    rendering++;
    try {
    const staging = doc.createDocumentFragment();
    const stagedSwatches = new Map<string, ((active: boolean) => void)[]>();
    const text = { ...defaults, ...options.texts };

    const links = options.groups ?? groupJumpLinks(options.edges, options.jumps);
    const normalize = (edge: WorkflowJumpEdge): WorkflowJumpEdge => {
      const value = normalizeWorkflowEdgeSemantics(edge);
      const data = edge.data && typeof edge.data === 'object' && !Array.isArray(edge.data) ? edge.data as Record<string, unknown> : {};
      const familyLabel = edge.familyLabel ?? data.familyLabel;
      return { ...edge, label: value.label, variant: value.failure ? 'failure' : 'default', tone: value.tone, possible: value.possible, context: value.context, execution: value.execution, familyLabel: typeof familyLabel === 'string' ? familyLabel.trim() || undefined : undefined };
    };
    const outgoing = (links.outgoing.get(options.nodeId) ?? []).map(normalize);
    const incoming = (links.incoming.get(options.nodeId) ?? []).map(normalize);
    const renderedNodeId = options.nodeId;
    const currentJump = (edge: WorkflowJumpEdge, direction: 'incoming' | 'outgoing') => {
      const token = revision; const current = options;
      const stale = () => destroyed || disposing || revision !== token || options !== current;
      if (stale() || current.nodeId !== renderedNodeId || !current.jumps.has(edge.id) || stale()) return false;
      const candidates = current.groups ? (current.groups[direction].get(renderedNodeId) ?? []) : current.edges;
      if (stale()) return false;
      for (const item of candidates) {
        if (stale()) return false;
        const id = item.id; if (stale()) return false;
        const source = item.source; if (stale()) return false;
        const target = item.target; if (stale()) return false;
        if (id === edge.id && source === edge.source && target === edge.target) return true;
      }
      return false;
    };
    const names = (items: readonly WorkflowJumpEdge[], target: (edge: WorkflowJumpEdge) => string, direction: 'incoming' | 'outgoing') => {
      const base = items.map((edge) => [text.jump(target(edge), edge.label, edge.variant === 'failure'), text.describe(edge, direction)].filter(Boolean).join(', '));
      const total = new Map<string, number>();
      const seen = new Map<string, number>();
      for (const name of base) total.set(name, (total.get(name) ?? 0) + 1);
      return base.map((name) => {
        const index = (seen.get(name) ?? 0) + 1;
        seen.set(name, index);
        return total.get(name)! > 1 ? text.numbered(name, index, total.get(name)!) : name;
      });
    };
    const swatch = (button: HTMLButtonElement, edge: WorkflowJumpEdge, incremental = false) => {
      const presentation = incremental && options.edgePresentation?.name ? { ...options.edgePresentation, name: undefined } : options.edgePresentation;
      const style = resolveWorkflowEdgePresentation({ ...normalizeWorkflowEdgeSemantics(edge), dimmed: false }, presentation);
      const svg = doc.createElementNS('http://www.w3.org/2000/svg', 'svg'); svg.setAttribute('viewBox', '0 0 40 16'); svg.setAttribute('width', '40'); svg.setAttribute('height', '16'); svg.setAttribute('aria-hidden', 'true'); svg.dataset.jumpSwatch = edge.id;
      const path = doc.createElementNS(svg.namespaceURI, 'path'); path.setAttribute('d', 'M8 8 H32'); path.setAttribute('fill', 'none'); path.setAttribute('stroke', style.stroke); path.setAttribute('stroke-width', style.cssWidth ?? String(style.width)); if (style.dash !== 'none' || style.cssDash) path.setAttribute('stroke-dasharray', style.cssDash ?? style.dash); path.setAttribute('opacity', String(style.opacity)); svg.append(path);
      const end = doc.createElementNS(svg.namespaceURI, 'path'); end.setAttribute('d', 'M31 4 L38 8 L31 12'); end.setAttribute('stroke', style.markerStroke); end.setAttribute('fill', style.markerFill); end.setAttribute('opacity', String(style.opacity)); svg.append(end);
      if (style.startMarker) { const diamond = doc.createElementNS(svg.namespaceURI, 'path'); diamond.setAttribute('d', 'M1 8 L5 4 L9 8 L5 12 Z'); diamond.setAttribute('fill', 'none'); diamond.setAttribute('stroke', style.markerStroke); diamond.setAttribute('opacity', String(style.opacity)); svg.append(diamond); }
      if (style.failureMark) {
        const mark = doc.createElementNS(svg.namespaceURI, 'g'); mark.setAttribute('data-jump-failure-mark', '');
        mark.setAttribute('transform', 'translate(16 4) scale(0.3333)'); mark.setAttribute('fill', 'none');
        mark.setAttribute('stroke', 'var(--graphkit-edge-failure-icon, var(--bh-color-icon-danger))'); mark.setAttribute('stroke-width', '2');
        mark.setAttribute('stroke-linecap', 'round'); mark.setAttribute('stroke-linejoin', 'round');
        const circle = doc.createElementNS(svg.namespaceURI, 'circle'); circle.setAttribute('cx', '12'); circle.setAttribute('cy', '12'); circle.setAttribute('r', '10'); circle.setAttribute('fill', 'var(--graphkit-label-bg, var(--bh-diagram-edge-label-bg))');
        const cross = doc.createElementNS(svg.namespaceURI, 'path'); cross.setAttribute('d', 'M15 9 9 15 M9 9 15 15'); mark.append(circle, cross); svg.append(mark);
      }
      button.prepend(svg);
    };
    const recordSwatch = (button: HTMLButtonElement, edge: WorkflowJumpEdge) => {
      const active = options.emphasizedNode != null && (edge.source === options.emphasizedNode || edge.target === options.emphasizedNode);
      swatch(button, { ...edge, active: !!edge.active || active });
      const update = (nextActive: boolean) => {
        const stamp = revision; const temp = doc.createElement('button');
        swatch(temp, { ...edge, active: !!edge.active || nextActive }, true);
        if (destroyed || disposing || stamp !== revision || !root.contains(button)) return;
        const previous = button.querySelector('[data-jump-swatch]'); const next = temp.firstElementChild;
        if (previous && next) previous.replaceWith(next);
      };
      const list = stagedSwatches.get(edge.id); if (list) list.push(update); else stagedSwatches.set(edge.id, [update]);
    };
    const outNames = names(outgoing, (edge) => edge.target, 'outgoing');
    const max = options.maxChips === undefined ? 2 : Math.max(0, Math.floor(options.maxChips) || 0);
    const overflow = doc.createElement('div'); overflow.hidden = !overflowOpen; overflow.dataset.jumpList = 'outgoing'; overflow.setAttribute('role', 'group');
    outgoing.forEach((edge, index) => {
      const button = makeButton(outNames[index]!, `${edge.label ? `${edge.label} ` : ''}↳ ${text.chip?.(edge.target) ?? edge.target}`);
      button.dataset.jump = edge.id;
      button.dataset.jumpDirection = 'outgoing';
      recordSwatch(button, edge);
      button.addEventListener('click', () => { if (destroyed || disposing || !root.contains(button)) return; if (index >= max) { overflow.hidden = true; const trigger = root.querySelector<HTMLButtonElement>('[data-jump-overflow]'); trigger?.setAttribute('aria-expanded', 'false'); trigger?.focus(); } if (currentJump(edge, 'outgoing')) options.onJump(edge.target, edge.id); });
      if (index >= max) { button.style.removeProperty('background'); button.style.removeProperty('border'); }
      (index < max ? staging : overflow).append(button);
    });
    if (outgoing.length > max) {
      const title = text.more(outgoing.length - max, options.nodeId); const trigger = makeButton(title, `+${outgoing.length - max}`); trigger.dataset.jumpOverflow = ''; trigger.setAttribute('aria-expanded', String(overflowOpen)); overflow.setAttribute('aria-label', title);
      const close = () => { overflow.hidden = true; trigger.setAttribute('aria-expanded', 'false'); };
      trigger.addEventListener('click', () => toggleList('outgoing'));
      const escape = (event: KeyboardEvent) => { if (destroyed || disposing || event.defaultPrevented || event.isComposing || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return; if (event.key === 'Escape' && !overflow.hidden) { event.stopPropagation(); close(); trigger.focus(); } };
      trigger.addEventListener('keydown', escape); overflow.addEventListener('keydown', escape);
      staging.append(trigger, overflow);
    }
    if (incoming.length) {
      const title = text.incoming(incoming.length, options.nodeId);
      const trigger = makeButton(title, `↲ ${incoming.length}`);
      trigger.dataset.jumpCounter = '';
      trigger.setAttribute('aria-expanded', String(incomingOpen));
      const list = doc.createElement('div');
      list.dataset.jumpList = 'incoming';
      list.setAttribute('role', 'group');
      list.setAttribute('aria-label', title);
      list.hidden = !incomingOpen;
      const inNames = names(incoming, (edge) => edge.source, 'incoming');
      const close = () => { list.hidden = true; trigger.setAttribute('aria-expanded', 'false'); };
      trigger.addEventListener('click', () => toggleList('incoming'));
      incoming.forEach((edge, index) => {
        const button = makeButton(inNames[index]!, text.chip?.(edge.source) ?? edge.source);
        button.dataset.jump = edge.id;
        button.dataset.jumpDirection = 'incoming'; button.style.removeProperty('background'); button.style.removeProperty('border');
        recordSwatch(button, edge);
        button.addEventListener('click', () => { if (destroyed || disposing || !root.contains(button)) return; close(); trigger.focus(); if (currentJump(edge, 'incoming')) options.onJump(edge.source, edge.id); });
        list.append(button);
      });
      const escape = (event: KeyboardEvent) => {
        if (destroyed || disposing || event.defaultPrevented || event.isComposing || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
        if (event.key !== 'Escape' || list.hidden) return;
        event.stopPropagation();
        close();
        trigger.focus();
      };
      trigger.addEventListener('keydown', escape);
      list.addEventListener('keydown', escape);
      staging.append(trigger, list);
    }
    if (options.onBack) {
      const button = makeButton(text.back, text.back);
      button.dataset.jumpBack = '';
      button.addEventListener('click', () => { if (!destroyed && !disposing) options.onBack?.(); });
      staging.append(button);
    }
    if (options.onFit) {
      const button = makeButton(text.fit, text.fit);
      button.dataset.jumpFit = '';
      button.addEventListener('click', () => { if (!destroyed && !disposing) options.onFit?.(); });
      staging.append(button);
    }
    if (destroyed || frame !== revision) return;
    const restore = !!focus && activeElement() === active;
    root.setAttribute('aria-label', text.navigation); root.replaceChildren(staging); swatches = stagedSwatches;
    if (restore && !destroyed && frame === revision && focus) {
      let target: HTMLElement | undefined;
      if (focus.edge !== undefined) target = [...root.querySelectorAll<HTMLElement>('[data-jump]')].find(item => item.dataset.jump === focus.edge && item.dataset.jumpDirection === focus.direction && !item.closest('[hidden]'));
      if (!target && focus.overflow) target = root.querySelector<HTMLElement>('[data-jump-overflow]') ?? undefined;
      if (!target && focus.counter) target = root.querySelector<HTMLElement>('[data-jump-counter]') ?? undefined;
      if (!target && focus.back) target = root.querySelector<HTMLElement>('[data-jump-back]') ?? undefined;
      if (!target && focus.fit) target = root.querySelector<HTMLElement>('[data-jump-fit]') ?? undefined;
      if (!target && focus.direction === 'outgoing') target = root.querySelector<HTMLElement>('[data-jump-overflow]') ?? undefined;
      if (!target && focus.direction === 'incoming') target = root.querySelector<HTMLElement>('[data-jump-counter]') ?? undefined;
      const currentFocus = activeElement();
      if ((!currentFocus || currentFocus === doc.body) && !destroyed) (target ?? root).focus({ preventScroll: true });
    }
    if (!destroyed && frame === revision && (overflowOpen || incomingOpen)) reposition();
    } finally {
      rendering--;
      focusInside = root.contains(activeElement());
    }
  };
  root.addEventListener('pointerdown', (event) => { if (!destroyed && !disposing) event.stopPropagation(); });
  root.addEventListener('click', (event) => { if (!destroyed && !disposing) event.stopPropagation(); });
  root.addEventListener('wheel', (event) => { if (!destroyed && !disposing && event.composedPath().some(target => target instanceof doc.defaultView!.HTMLElement && target.hasAttribute('data-jump-list'))) event.stopPropagation(); });
  root.addEventListener('keydown', (event) => { if (!destroyed && !disposing && (event.key === 'Enter' || event.key === ' ')) event.stopPropagation(); });
  root.addEventListener('pointerenter', () => { if (destroyed || disposing) return; pointerInside = true; setReveal(true); });
  root.addEventListener('pointerleave', () => { if (destroyed || disposing) return; pointerInside = false; setReveal(focusInside); });
  root.addEventListener('focusin', () => { if (destroyed || disposing) return; focusInside = true; setReveal(true); });
  root.addEventListener('focusout', (event) => { if (destroyed || disposing) return;
    if (rendering) return;
    focusInside = root.contains(event.relatedTarget as Node | null);
    setReveal(pointerInside || focusInside);
  });
  host.append(root);
  let releaseStyles: (() => void) | undefined;
  try { releaseStyles = acquireJumpStyles(host); render(); } catch (error) { releaseStyles?.(); root.remove(); throw error; }
  return {
    update(next) {
      if (destroyed) throw new Error('Jump controls have been destroyed.');
      if (disposing) return;
      validate(next);
      const change = ++revision; const previous = options;
      const sameNode = next.nodeId === options.nodeId;
      if (revealed && (next.nodeId !== options.nodeId || next.onReveal !== options.onReveal)) setReveal(false);
      if (destroyed || change !== revision) return;
      options = next;
      try { render(sameNode); } catch (error) { if (!destroyed && change === revision) options = previous; throw error; }
      if (!destroyed && change === revision) setReveal(pointerInside || focusInside);
    },
    closeLists,
    reposition,
    setEdgeActive(edgeId, active) { if (destroyed || disposing) return; for (const update of swatches.get(edgeId) ?? []) { if (destroyed || disposing) return; update(active); } },
    destroy() {
      if (destroyed || disposing) return;
      disposing = true; revision++;
      try { setReveal(false); } finally { destroyed = true; disposing = false; swatches.clear(); root.remove(); releaseStyles?.(); }
    },
  };
}
