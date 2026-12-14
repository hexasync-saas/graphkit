import { shapeBands, shapeOutline } from './routing/shapes.js';
import type { WorkflowCanvasNode } from './canvas.js';
import { workflowNodeExecutionPresentation } from './node-execution.js';

/** A built-in group's independent card and measured header, including space for its toggle. */
export function createWorkflowGroupHeader(doc: Document, onGeometryChange: () => void) {
  const header = doc.createElement('div'); header.dataset.workflowGroupHeader = '';
  Object.assign(header.style, { position: 'relative', display: 'flex', alignItems: 'center', gap: 'var(--bh-space-050)', width: 'max-content', boxSizing: 'border-box' });
  const card = doc.createElement('div'); card.dataset.workflowGroupCard = '';
  Object.assign(card.style, { position: 'relative', boxSizing: 'border-box', minWidth: '0', width: 'var(--bh-diagram-card-width, 15rem)', maxWidth: '100%', padding: 'var(--bh-diagram-padding)', color: 'var(--graphkit-node-title, var(--bh-diagram-node-title))' });
  const svg = doc.createElementNS('http://www.w3.org/2000/svg', 'svg'); svg.setAttribute('aria-hidden', 'true');
  Object.assign(svg.style, { position: 'absolute', inset: '0', width: '100%', height: '100%', overflow: 'visible', pointerEvents: 'none' });
  const outline = doc.createElementNS('http://www.w3.org/2000/svg', 'path'); outline.dataset.workflowGroupOutline = ''; svg.append(outline);
  const content = doc.createElement('div'); content.dataset.builtinNodeCard = ''; content.style.position = 'relative'; content.style.minWidth = '0'; content.style.width = '100%';
  card.append(svg, content); const toggleSpace = doc.createElement('span'); toggleSpace.setAttribute('aria-hidden', 'true'); Object.assign(toggleSpace.style, { display: 'block', flex: 'none', width: 'var(--bh-size-target-minimum, 1.5rem)', height: 'var(--bh-size-target-minimum, 1.5rem)' }); header.append(card, toggleSpace); let requestedToggle: { width: number; height: number; styleWidth: string; styleHeight: string } | undefined;
  let current: WorkflowCanvasNode | undefined; let bandFill = 'var(--bh-diagram-tile-bg)'; let destroyed = false; let last = ''; let headerHeight = 0;
  /** Writes only a changed value: each write makes the browser compute the layout again for the next header that is read. */
  const set = (element: Element, name: string, value: string) => { if (element.getAttribute(name) !== value) element.setAttribute(name, value); };
  const draw = (width: number, height: number) => {
    if (destroyed || !current || !(width > 0 && height > 0)) return;
    const shape = current.shape ?? 'rect'; const execution = workflowNodeExecutionPresentation(current.cardLook?.execution?.state);
    set(outline, 'd', shapeOutline(shape, 0, 0, width, height, 0)); set(outline, 'fill', 'var(--graphkit-node-fill, var(--bh-diagram-node-fill))'); set(outline, 'stroke', 'var(--graphkit-node-stroke, var(--graphkit-contrast-node-border, var(--bh-color-border)))'); outline.style.strokeWidth = execution.focusedWidth ? 'var(--bh-border-width-focused)' : ''; outline.style.strokeDasharray = execution.dash ?? '';
    if (shape === 'subroutine') {
      const path = (name: string) => { let item = svg.querySelector<SVGPathElement>(`[${name}]`); if (!item) { item = doc.createElementNS('http://www.w3.org/2000/svg', 'path'); item.setAttribute(name, ''); svg.append(item); } return item; };
      const bands = shapeBands(shape, 0, 0, width, height, 0); const fill = path('data-workflow-group-bands'); set(fill, 'd', bands.bands); set(fill, 'fill', bandFill);
      const divider = path('data-workflow-group-dividers'); set(divider, 'd', bands.dividers); set(divider, 'fill', 'none'); set(divider, 'stroke', 'var(--graphkit-node-stroke, var(--graphkit-contrast-node-border, var(--bh-color-border)))');
      const edge = path('data-workflow-group-edge'); set(edge, 'd', outline.getAttribute('d')!); set(edge, 'fill', 'none'); set(edge, 'stroke', 'var(--graphkit-node-stroke, var(--graphkit-contrast-node-border, var(--bh-color-border)))'); edge.style.strokeWidth = outline.style.strokeWidth; edge.style.strokeDasharray = execution.dash === '4 3' ? execution.dash : '';
    } else svg.querySelectorAll('[data-workflow-group-bands], [data-workflow-group-dividers], [data-workflow-group-edge]').forEach(item => item.remove());
  };
  /** Reads the geometry now and returns the writes that follow from it, so several headers can be read before any is written. */
  const read = (): (() => void) => {
    if (destroyed || !header.isConnected) return () => {};
    const [width, height] = [header.offsetWidth, header.offsetHeight]; const [cardWidth, cardHeight] = [card.offsetWidth, card.offsetHeight];
    const next = [header.offsetLeft, header.offsetTop, width, height, card.offsetLeft, card.offsetTop, cardWidth, cardHeight].join(':');
    // The outline lies over the card and takes no space, so drawing it does not change what was read.
    return () => { if (destroyed) return; draw(cardWidth, cardHeight); if (height > 0) headerHeight = height; if (next !== last) { last = next; onGeometryChange(); } };
  };
  const measure = () => read()();
  const Observer = doc.defaultView?.ResizeObserver; const observer = Observer ? new Observer(measure) : undefined; observer?.observe(header); observer?.observe(card);
  return { header, card, content, read, measure, setToggleSize(width: number, height: number) {
    // CSSOM serializes fractional px rounded (24 / 0.7 -> "34.2857px"), so compare the requested numbers and the strings the style
    // reported after the last write; a style the host cleared or replaced is rewritten and reported as a change.
    if (requestedToggle && requestedToggle.width === width && requestedToggle.height === height && toggleSpace.style.width === requestedToggle.styleWidth && toggleSpace.style.height === requestedToggle.styleHeight) return false;
    toggleSpace.style.width = `${width}px`; toggleSpace.style.height = `${height}px`;
    requestedToggle = { width, height, styleWidth: toggleSpace.style.width, styleHeight: toggleSpace.style.height }; return true;
  }, getHeaderHeight() { return header.isConnected && header.offsetHeight > 0 ? header.offsetHeight : headerHeight; }, update(node: WorkflowCanvasNode, framed: boolean, toneFill?: string) { current = node; bandFill = toneFill ?? 'var(--bh-diagram-tile-bg)'; header.dataset.workflowGroupFramed = String(framed); header.style.marginInline = framed ? 'auto' : '0'; toggleSpace.hidden = node.group?.collapsible === false; toggleSpace.style.display = toggleSpace.hidden ? 'none' : 'block'; const stadium = node.shape === 'stadium'; const contentSized = node.cardLook?.sizing === 'content' && !['stadium', 'diamond', 'ellipse'].includes(node.shape ?? 'rect'); card.style.width = stadium || contentSized ? 'max-content' : 'var(--bh-diagram-card-width, 15rem)'; card.style.minWidth = stadium ? '112px' : contentSized ? 'var(--bh-diagram-card-width, 15rem)' : '0'; card.style.maxWidth = stadium ? 'var(--bh-diagram-card-width, 15rem)' : contentSized ? 'calc(2 * var(--bh-diagram-card-width, 15rem))' : '100%'; }, destroy() { if (destroyed) return; destroyed = true; observer?.disconnect(); header.remove(); } };
}
