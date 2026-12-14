import { createWorkflowChromeIcon, installWorkflowChromeFocusRing } from './chrome-icons.js';
import { loopEdges } from './graph-query.js';
import { shapeBands, shapeOutline, type NodeShape } from './routing/index.js';
import { normalizeWorkflowEdgeSemantics, resolveWorkflowEdgePresentation, type WorkflowEdgeExecution, type WorkflowEdgePresentationOptions, type WorkflowEdgeSemantics } from './edge-presentation.js';

export interface LegendNode { id: string }
export interface LegendEdge {
  id: string; source: string; target: string; label?: unknown;
  variant?: unknown; possible?: unknown; certainty?: unknown; context?: unknown; execution?: unknown; tone?: unknown;
  data?: { label?: unknown; variant?: unknown; possible?: unknown; certainty?: unknown; context?: unknown; execution?: unknown; tone?: unknown };
}
/** An icon factory must return a fresh, unparented node; the legend owns it until replacement or destruction. */
export interface LegendKind {
  kind: string; label: string; shape?: NodeShape; icon?: () => Node;
  /** Mounted per legend render; the returned disposer releases host framework content. */
  renderIcon?: (container: HTMLElement) => { dispose(): void };
}
export interface LegendState { nodes: readonly LegendNode[]; edges: readonly LegendEdge[]; kinds?: readonly LegendKind[]; jumpsVisible?: boolean; traceActive?: boolean }
export interface LegendTexts {
  title: string; kinds: string; arrows: string; arrow: string; failure: string; possible: string; context: string;
  executionReached: string; executionUnfinished: string; executionFailed: string; executionNotTaken: string;
  loopsBack: string; branchLabel: string; jumpLinks: string; jumpChip: string; jumpCounter: string;
  trace: string; onTrace: string; offTrace: string; close: string; exampleNode: string;
}
export interface LegendOptions { open?: boolean; texts?: Partial<LegendTexts>; presentation?: WorkflowEdgePresentationOptions; onOpenChange?: (open: boolean) => void }
export interface WorkflowLegend { update(state: LegendState): void; setTexts(texts: Partial<LegendTexts>): void; setOpen(open: boolean): void; destroy(): void }

const SVG = 'http://www.w3.org/2000/svg';
const safeKind = (value: string) => value.length > 0 && !/[^A-Za-z0-9_-]/.test(value);
const TEXTS: LegendTexts = { title: 'Legend', kinds: 'Kinds', arrows: 'Arrows', arrow: 'Arrow', failure: 'Failure', possible: 'Possible', context: 'Context', executionReached: 'Run reached', executionUnfinished: 'Run unfinished', executionFailed: 'Run failed', executionNotTaken: 'Run not taken', loopsBack: 'Loops back', branchLabel: 'Branch label', jumpLinks: 'Jump links', jumpChip: 'Jump to a far node', jumpCounter: 'Jumps arriving here', trace: 'Trace', onTrace: 'On the trace', offTrace: 'Off the trace', close: 'Close legend', exampleNode: 'NODE' };

/** Legend entries follow the actual graph; labels and node kinds are supplied by the host. */
export function createWorkflowLegend(host: HTMLElement, initial: LegendState, options: LegendOptions = {}): WorkflowLegend {
  const doc = host.ownerDocument;
  const section = doc.createElement('section');
  section.className = 'graphkit-legend';
  section.setAttribute('aria-label', options.texts?.title ?? TEXTS.title);
  Object.assign(section.style, { boxSizing: 'border-box', minWidth: '0', maxWidth: 'min(560px, 100%)', overflowWrap: 'anywhere', padding: 'var(--bh-space-100)', background: 'var(--graphkit-chrome-bg, var(--bh-diagram-panel-bg))', color: 'var(--graphkit-chrome-fg, var(--bh-diagram-node-title))', border: 'var(--bh-border-width-default) solid var(--graphkit-chrome-border, var(--bh-diagram-panel-border))', borderRadius: 'var(--bh-radius-100)', boxShadow: 'var(--graphkit-chrome-shadow, var(--bh-elevation-shadow-overlay))' });
  section.addEventListener('wheel', event => { if (!destroyed) event.stopPropagation(); });
  host.append(section);
  let state = initial;
  let open = options.open ?? false;
  let texts = options.texts ?? {};
  let destroyed = false;
  let revision = 0;
  let committedRevision = 0;
  let openRevision = 0;
  let mountedIcons: { dispose(): void }[] = [];
  const disposeIcons = (items: readonly { dispose(): void }[]) => {
    const errors: unknown[] = [];
    for (const item of items) try { item.dispose(); } catch (error) { errors.push(error); }
    if (errors.length === 1) throw errors[0];
    if (errors.length) throw new AggregateError(errors, 'Legend icon cleanup failed.');
  };
  const activeElement = (): Element | null => { const tree = section.getRootNode(); return tree.nodeType === 11 && 'activeElement' in tree ? (tree as ShadowRoot).activeElement : doc.activeElement; };
  const moveFocusOut = () => {
    if (!section.contains(activeElement())) return;
    const canvas = section.closest<HTMLElement>('.graphkit-canvas');
    if (canvas?.isConnected && canvas.tabIndex >= 0 && !canvas.hidden) canvas.focus({ preventScroll: true });
  };
  const setOpen = (next: boolean) => {
    if (destroyed) return;
    const attempt = ++openRevision;
    if (!next) moveFocusOut();
    if (destroyed || attempt !== openRevision) return;
    open = next; section.hidden = !open; options.onOpenChange?.(open);
  };
  const render = () => {
    const currentRevision = ++revision;
    const created: { dispose(): void }[] = [];
    let committed = false;
    try {
    const renderState = state;
    const renderTexts = texts;
    const t = (key: keyof LegendTexts) => renderTexts[key] ?? TEXTS[key];
    const oldClose = section.querySelector('button');
    const header = doc.createElement('div');
    Object.assign(header.style, { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 'var(--bh-space-100)' });
    const title = doc.createElement('strong'); title.textContent = t('title'); Object.assign(title.style, { minWidth:'0', overflowWrap:'anywhere', color:'var(--graphkit-legend-muted, inherit)' });
    const close = doc.createElement('button'); close.type = 'button'; close.append(createWorkflowChromeIcon(doc, 'close')); installWorkflowChromeFocusRing(close); close.setAttribute('aria-label', t('close')); close.title = t('close'); close.addEventListener('click', () => { if (!destroyed) setOpen(false); });
    Object.assign(close.style, { display:'inline-grid', flexShrink:'0', placeItems:'center', width:'var(--bh-size-target-touch)', height:'var(--bh-size-target-touch)', padding:'0', border:'0', borderRadius:'var(--bh-radius-050)', color:'var(--graphkit-chrome-fg, var(--bh-color-icon))', background:'transparent', cursor:'pointer' });
    close.addEventListener('mouseenter', () => { close.style.background = 'var(--graphkit-chrome-hover, var(--bh-color-surface-overlay-hover))'; });
    close.addEventListener('mouseleave', () => { close.style.background = 'transparent'; });
    close.addEventListener('focus', () => { if (close.matches(':focus-visible')) { close.style.outline = 'var(--graphkit-focus-outline, var(--graphkit-contrast-focus-width, var(--bh-border-width-focused)) solid var(--bh-color-border-focus))'; close.style.outlineOffset = 'var(--graphkit-focus-outline-offset, var(--bh-state-focus-offset))'; } });
    close.addEventListener('blur', () => { close.style.outline = ''; close.style.outlineOffset = ''; });
    header.append(title, close);
    const groups = doc.createElement('div'); Object.assign(groups.style, { display: 'flex', flexWrap: 'wrap', minWidth: '0', maxWidth: '100%', gap: 'var(--bh-space-150)' });
    const group = (heading: string) => {
      const wrapper = doc.createElement('div'); Object.assign(wrapper.style, { minWidth:'0', maxWidth:'100%', overflowWrap:'anywhere' }); const label = doc.createElement('strong'); label.textContent = heading;
      const list = doc.createElement('ul'); list.setAttribute('aria-label', heading); Object.assign(list.style, { listStyle: 'none', margin: '0', padding: '0' });
      wrapper.append(label, list); groups.append(wrapper); return list;
    };
    const row = (list: HTMLElement, text: string, sample: Node) => {
      const li = doc.createElement('li'); Object.assign(li.style, { display: 'flex', alignItems: 'center', gap: 'var(--bh-space-075)' });
      const visual = doc.createElement('span'); visual.setAttribute('aria-hidden', 'true'); visual.style.flexShrink = '0'; visual.append(sample);
      const label = doc.createElement('span'); Object.assign(label.style, { minWidth:'0', overflowWrap:'anywhere', color:'var(--graphkit-legend-muted, inherit)' }); label.textContent = text; li.append(visual, label); list.append(li);
    };
    const sample = (kind: 'arrow' | 'failure' | 'possible' | 'context' | 'reached' | 'unfinished' | 'failed' | 'notTaken' | 'loop' | 'label' | 'trace' | 'faded', edge?: WorkflowEdgeSemantics) => {
      const semantics: WorkflowEdgeSemantics = edge ?? { source: 'a', target: 'b', ...(kind === 'failure' ? { failure: true } : {}), ...(kind === 'possible' ? { possible: true } : {}), ...(kind === 'context' ? { context: true } : {}), ...(['reached', 'unfinished', 'failed', 'notTaken'].includes(kind) ? { execution: kind as WorkflowEdgeExecution } : {}), ...(kind === 'trace' ? { traced: true } : {}), ...(kind === 'faded' ? { dimmed: true } : {}) };
      const presentation = resolveWorkflowEdgePresentation(semantics, options.presentation);
      const svg = doc.createElementNS(SVG, 'svg'); svg.setAttribute('viewBox', '0 0 40 16'); svg.setAttribute('width', '40'); svg.setAttribute('height', '16');
      const path = doc.createElementNS(SVG, 'path');
      path.setAttribute('d', kind === 'loop' ? 'M32 13 H7 Q3 13 3 9 V8 Q3 4 7 4 H33' : 'M2 8 H33');
      path.setAttribute('fill', 'none'); path.setAttribute('stroke', presentation.stroke); path.setAttribute('stroke-width', presentation.cssWidth ?? String(presentation.width));
      if (presentation.dash !== 'none' || presentation.cssDash) path.setAttribute('stroke-dasharray', presentation.cssDash ?? presentation.dash);
      path.setAttribute('opacity', String(presentation.opacity)); svg.append(path);
      const arrow = doc.createElementNS(SVG, 'path'); arrow.setAttribute('d', kind === 'loop' ? 'M33 0.5 L39 4 L33 7.5' : 'M33 4.5 L39 8 L33 11.5');
      arrow.setAttribute('fill', presentation.markerFill); arrow.setAttribute('stroke', presentation.markerStroke); arrow.setAttribute('opacity', String(presentation.opacity)); svg.append(arrow);
      if (presentation.startMarker === 'diamond') { const diamond = doc.createElementNS(SVG, 'path'); diamond.setAttribute('d', 'M2 8 L7 5 L12 8 L7 11 Z'); diamond.setAttribute('fill', 'var(--bh-diagram-panel-bg)'); diamond.setAttribute('stroke', presentation.markerStroke); diamond.setAttribute('opacity', String(presentation.opacity)); svg.append(diamond); }
      if (presentation.failureMark) {
        const mark = doc.createElementNS(SVG, 'g'); mark.setAttribute('data-legend-failure-mark', ''); if (semantics.dimmed) mark.setAttribute('opacity', '0.18'); mark.setAttribute('transform', 'translate(16 4) scale(0.3333)'); mark.setAttribute('fill', 'none'); mark.setAttribute('stroke', 'var(--graphkit-edge-failure-icon, var(--bh-color-icon-danger))'); mark.setAttribute('stroke-width', '2'); mark.setAttribute('stroke-linecap', 'round'); mark.setAttribute('stroke-linejoin', 'round');
        const circle = doc.createElementNS(SVG, 'circle'); circle.setAttribute('cx', '12'); circle.setAttribute('cy', '12'); circle.setAttribute('r', '10'); circle.setAttribute('fill', 'var(--graphkit-label-bg, var(--bh-diagram-edge-label-bg))');
        const cross = doc.createElementNS(SVG, 'path'); cross.setAttribute('d', 'M15 9 9 15 M9 9 15 15'); mark.append(circle, cross); svg.append(mark);
      }
      if (kind === 'label') {
        const pill = doc.createElementNS(SVG, 'rect');
        pill.setAttribute('x', '12'); pill.setAttribute('y', '3'); pill.setAttribute('width', '15'); pill.setAttribute('height', '10'); pill.setAttribute('rx', '5');
        pill.setAttribute('fill', 'var(--graphkit-label-bg, var(--bh-diagram-edge-label-bg))');
        pill.setAttribute('stroke', 'var(--graphkit-contrast-label, var(--graphkit-label-border, var(--bh-color-border)))'); svg.append(pill);
        const labelMark = doc.createElementNS(SVG, 'line');
        labelMark.setAttribute('x1', '15'); labelMark.setAttribute('x2', '24'); labelMark.setAttribute('y1', '8'); labelMark.setAttribute('y2', '8');
        labelMark.setAttribute('stroke', 'var(--graphkit-contrast-label, var(--graphkit-label-fg, var(--bh-diagram-edge-label-text)))');
        labelMark.setAttribute('stroke-width', '2'); labelMark.setAttribute('stroke-linecap', 'round'); svg.append(labelMark);
      }
      return svg;
    };
    if (renderState.kinds?.length) {
      const kinds = group(t('kinds'));
      for (const kind of renderState.kinds) {
        if (kind.renderIcon !== undefined && typeof kind.renderIcon !== 'function') throw new TypeError('Invalid legend icon renderer.');
        const visual = doc.createElement('span');
        if (safeKind(kind.kind)) visual.className = `graphkit-legend-kind--${kind.kind}`;
        if (!kind.shape) Object.assign(visual.style, { background:'var(--graphkit-legend-kind-bg, transparent)', color:'var(--graphkit-legend-kind-fg, inherit)' });
        if (kind.shape) {
          Object.assign(visual.style, { position:'relative', display:'inline-grid', placeItems:'center', width:'34px', height:'22px', color:'var(--graphkit-legend-kind-fg, inherit)' });
          const svg = doc.createElementNS(SVG, 'svg'); svg.setAttribute('viewBox', '0 0 34 22'); svg.setAttribute('width', '34'); svg.setAttribute('height', '22');
          const path = doc.createElementNS(SVG, 'path'); path.setAttribute('d', shapeOutline(kind.shape, .5, .5, 33, 21, 3, 7)); path.setAttribute('fill', 'var(--graphkit-legend-kind-bg, var(--bh-diagram-node-fill))'); path.setAttribute('stroke', 'var(--graphkit-contrast-node-border, var(--graphkit-legend-kind-fg, var(--bh-diagram-node-border)))'); svg.append(path);
          Object.assign(svg.style, { position:'absolute', inset:'0', width:'100%', height:'100%' });
          const bands = shapeBands(kind.shape, .5, .5, 33, 21, 3, 4).dividers;
          if (bands) { const divider = doc.createElementNS(SVG, 'path'); divider.setAttribute('d', bands); divider.setAttribute('stroke', 'var(--graphkit-contrast-node-border, var(--graphkit-legend-kind-fg, var(--bh-diagram-node-border)))'); divider.setAttribute('fill', 'none'); svg.append(divider); }
          visual.append(svg);
        }
        if (kind.renderIcon) {
          const icon = doc.createElement('span'); icon.dataset.legendIcon = ''; if (kind.shape) Object.assign(icon.style, { position:'relative', display:'grid', placeItems:'center' });
          const instance = kind.renderIcon(icon);
          if (!instance || typeof instance.dispose !== 'function') throw new TypeError('Legend icon renderer must provide dispose.');
          created.push(instance); visual.append(icon);
        } else if (kind.icon) {
          const icon = kind.icon();
          if (icon.parentNode || icon === host || icon.contains(host)) throw new Error('Legend icon factory must return an unparented node.');
          if (kind.shape) { const wrap = doc.createElement('span'); Object.assign(wrap.style, { position:'relative', display:'grid', placeItems:'center' }); wrap.append(icon); visual.append(wrap); }
          else visual.append(icon);
        }
        if (!kind.shape && !kind.icon && !kind.renderIcon) { visual.textContent = '■'; }
        row(kinds, kind.label, visual);
      }
    }
    const arrows = group(t('arrows')); row(arrows, t('arrow'), sample('arrow'));
    const semantics = renderState.edges.map(normalizeWorkflowEdgeSemantics);
    const failureEdges = semantics.filter(edge => edge.failure);
    const failureStyles = new Set<string>();
    for (const edge of failureEdges) {
      const style = resolveWorkflowEdgePresentation(edge, options.presentation); const key = JSON.stringify([style.stroke, style.cssWidth ?? style.width, style.cssDash ?? style.dash, style.failureMark, style.opacity, style.startMarker, style.endMarker]);
      if (!failureStyles.has(key)) { failureStyles.add(key); row(arrows, t('failure'), sample('failure', edge)); }
    }
    const possible = semantics.find(edge => edge.possible); if (possible) row(arrows, t('possible'), sample('possible', possible));
    const context = semantics.find(edge => edge.context); if (context) row(arrows, t('context'), sample('context', context));
    const executionRows = [['reached', 'executionReached'], ['unfinished', 'executionUnfinished'], ['failed', 'executionFailed'], ['notTaken', 'executionNotTaken']] as const;
    for (const [value, label] of executionRows) { const edge = semantics.find(item => item.execution === value); if (edge) row(arrows, t(label), sample(value, edge)); }
    if (loopEdges(renderState.nodes, renderState.edges).size) row(arrows, t('loopsBack'), sample('loop'));
    if (semantics.some(edge => !!edge.label)) row(arrows, t('branchLabel'), sample('label'));
    // Source parity: chip and counter samples are painted as the canvas paints its jump buttons, with source host tokens first.
    const jumpSample = (kind: 'chip' | 'counter', text: string) => {
      const span = doc.createElement('span'); span.dataset.legendJump = kind; span.textContent = text;
      Object.assign(span.style, { display:'inline-block', whiteSpace:'nowrap', fontSize:'var(--bh-font-size-100, 0.75rem)', lineHeight:'1.4', padding:'0 var(--bh-space-050)', borderRadius:'var(--bh-radius-100)', background:`var(--graphkit-${kind}-bg, var(--bh-diagram-node-fill))`, color:`var(--graphkit-${kind}-fg, var(--bh-diagram-node-title))`, border:'var(--bh-border-width-default) solid var(--bh-diagram-node-border)' });
      return span;
    };
    if (renderState.jumpsVisible) { const jumps = group(t('jumpLinks')); row(jumps, t('jumpChip'), jumpSample('chip', `↳ ${t('exampleNode')}`)); row(jumps, t('jumpCounter'), jumpSample('counter', '↲ 2')); }
    if (renderState.traceActive) { const trace = group(t('trace')); row(trace, t('onTrace'), sample('trace')); row(trace, t('offTrace'), sample('faded')); }
    if (destroyed || currentRevision !== revision) return;
    const restoreCloseFocus = open && oldClose !== null && activeElement() === oldClose;
    section.hidden = !open;
    section.setAttribute('aria-label', t('title'));
    section.replaceChildren(header, groups);
    committedRevision = currentRevision;
    const removed = mountedIcons; mountedIcons = created; committed = true;
    disposeIcons(removed);
    const activeAfterReplace = activeElement();
    if (restoreCloseFocus && !destroyed && currentRevision === revision && section.isConnected && (activeAfterReplace === null || activeAfterReplace === doc.body)) close.focus({ preventScroll: true });
    } catch (error) {
      if (!committed) try { disposeIcons(created.splice(0)); } catch (cleanup) { throw new AggregateError([error, cleanup], 'Legend render and icon cleanup failed.'); }
      throw error;
    } finally {
      if (!committed && currentRevision !== revision) disposeIcons(created);
    }
  };
  try { render(); } catch (error) { section.remove(); throw error; }
  return {
    update(next) {
      if (destroyed) throw new Error('Legend has been destroyed.');
      const previous = state; const before = revision; state = next;
      try { render(); } catch (error) { if (state === next && committedRevision <= before) state = previous; throw error; }
    },
    setTexts(next) {
      if (destroyed) throw new Error('Legend has been destroyed.');
      const previous = texts; const before = revision; texts = next;
      try { render(); } catch (error) { if (texts === next && committedRevision <= before) texts = previous; throw error; }
    },
    setOpen, destroy() { if (destroyed) return; destroyed = true; revision++; openRevision++; const previous = mountedIcons; mountedIcons = []; try { moveFocusOut(); } finally { try { disposeIcons(previous); } finally { section.remove(); } } }
  };
}
