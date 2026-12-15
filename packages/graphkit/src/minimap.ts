import { minimapClickPosition } from './minimap-click.js';
import { matchesWorkflowControl } from './interactive-roles.js';
import { centeredViewportOffset } from './viewport-offset.js';
import { copyValue } from './graph-value.js';
import { shapeBands, shapeOutline, type NodeShape } from './routing/index.js';
import type { WorkflowViewport } from './persistence.js';

export interface MinimapNode {
  id: string;
  label?: string;
  /** Plain data is copied for callbacks; opaque host objects retain their identity. */
  data?: unknown;
  position: { x: number; y: number };
  width: number;
  height: number;
  shape?: NodeShape;
  kind?: string;
  type?: string;
  dragging?: boolean;
  parentId?: string;
  hidden?: boolean;
  selected?: boolean;
  /** Source-mode fallback when nodeColor is absent; background takes precedence. */
  style?: { background?: string; backgroundColor?: string };
}
export interface MinimapState {
  nodes: readonly MinimapNode[];
  viewport: WorkflowViewport;
  pane: { width: number; height: number };
  trace?: ReadonlySet<string> | null;
}
export interface WorkflowMinimapNodeContext { readonly node: Readonly<MinimapNode>; readonly isParent: boolean; readonly faded: boolean; readonly color: string; readonly strokeColor: string; readonly strokeWidth: number; readonly borderRadius: number }
export interface WorkflowMinimapNodeRenderer { update(context: WorkflowMinimapNodeContext): void; dispose(): void }
export type WorkflowMinimapNodeFactory = (container: SVGGElement, context: WorkflowMinimapNodeContext) => WorkflowMinimapNodeRenderer;
export interface MinimapOptions {
  /** False keeps the map available when the graph fits in the viewport. */
  autoHide?: boolean;
  label?: string;
  /** Both default to true for compatibility with the existing minimap. */
  pannable?: boolean;
  zoomable?: boolean;
  maskColor?: string;
  maskStrokeColor?: string;
  maskStrokeWidth?: number;
  maskBorderRadius?: number;
  /** Minimap background; defaults to the design-token background. */
  bgColor?: string;
  /** Dimensions of the minimap in CSS pixels; defaults to 200 by 120. */
  width?: number;
  height?: number;
  /** Opt into Vue Flow minimap dimensions and viewport margin geometry. */
  geometryMode?: 'legacy' | 'vue-flow';
  /** Opt into source drag and wheel semantics and disabled-by-default input. */
  interactionMode?: 'legacy' | 'vue-flow';
  inversePan?: boolean;
  zoomStep?: number;
  /** Source-mode margin in minimap pixels; defaults to 5. */
  offsetScale?: number;
  /** Corner radius for rectangular node outlines, in flow coordinates. */
  nodeBorderRadius?: number;
  /** Opt into Vue Flow's rectangle for every node; default preserves node shapes. */
  nodeShapeMode?: 'legacy' | 'vue-flow';
  nodeColor?: string | ((node: Readonly<MinimapNode>) => string | undefined);
  nodeStrokeColor?: string | ((node: Readonly<MinimapNode>) => string | undefined);
  /** Host override in screen pixels. By default, selected and group outlines scale with the minimap. */
  nodeStrokeWidth?: number;
  nodeClassName?: string | ((node: Readonly<MinimapNode>) => string | undefined);
  /** Render custom SVG content for a node. The minimap owns the group and its lifecycle. */
  nodeRenderer?: WorkflowMinimapNodeFactory | null;
  /** Per-type renderers override nodeRenderer; unregistered types use the built-in shape. */
  nodeRenderers?: Readonly<Record<string, WorkflowMinimapNodeFactory>> | null;
  /** Click position in flow coordinates. Fires after a node click and preserves native bubbling. */
  onClick?: (event: Readonly<{ nativeEvent: MouseEvent; position: Readonly<{ x: number; y: number }> }>) => void;
  onViewportChange: (viewport: WorkflowViewport) => void;
}
export interface WorkflowMinimap { update(state: MinimapState): void; setLabel(label: string | undefined): void; setOptions(options: Partial<Omit<MinimapOptions, 'onViewportChange'>>): void; destroy(): void }

const SVG = 'http://www.w3.org/2000/svg';
const safeKind = (value: string) => value.length > 0 && !/[^A-Za-z0-9_-]/.test(value);
const MAP_WIDTH = 200;
const MAP_HEIGHT = 120;

/** Mount an independently owned, framework-neutral overview. Coordinates are graph coordinates. */
export function createWorkflowMinimap(host: HTMLElement, initial: MinimapState, options: MinimapOptions): WorkflowMinimap {
  const validate = (value: Partial<Omit<MinimapOptions, 'onViewportChange'>>) => {
    if (value.onClick !== undefined && typeof value.onClick !== 'function') throw new TypeError('Invalid minimap click callback.');
    if (value.nodeRenderer != null && typeof value.nodeRenderer !== 'function') throw new TypeError('Invalid minimap node renderer.');
    if (value.nodeRenderers != null && (typeof value.nodeRenderers !== 'object' || Array.isArray(value.nodeRenderers) || Object.values(value.nodeRenderers).some(factory => typeof factory !== 'function'))) throw new TypeError('Invalid minimap node renderers.');
    for (const key of ['pannable', 'zoomable', 'autoHide', 'inversePan'] as const) if (value[key] !== undefined && typeof value[key] !== 'boolean') throw new TypeError(`Invalid minimap ${key}.`);
    for (const key of ['maskStrokeWidth', 'maskBorderRadius', 'nodeStrokeWidth', 'nodeBorderRadius', 'offsetScale', 'zoomStep'] as const) if (value[key] !== undefined && (!Number.isFinite(value[key]) || value[key]! < 0)) throw new TypeError(`Invalid minimap ${key}.`);
    if (value.geometryMode !== undefined && !['legacy','vue-flow'].includes(value.geometryMode)) throw new TypeError('Invalid minimap geometry mode.');
    if (value.nodeShapeMode !== undefined && !['legacy','vue-flow'].includes(value.nodeShapeMode)) throw new TypeError('Invalid minimap node shape mode.');
    if (value.interactionMode !== undefined && !['legacy','vue-flow'].includes(value.interactionMode)) throw new TypeError('Invalid minimap interaction mode.');
    for (const key of ['width', 'height'] as const) if (value[key] !== undefined && (!Number.isFinite(value[key]) || value[key]! <= 0)) throw new TypeError(`Invalid minimap ${key}.`);
    const width = value.width ?? MAP_WIDTH; const height = value.height ?? (value.geometryMode === 'vue-flow' ? 150 : MAP_HEIGHT);
    if (!Number.isFinite(width / height) || !Number.isFinite(height / width)) throw new TypeError('Invalid minimap aspect ratio.');
    for (const key of ['maskColor', 'maskStrokeColor', 'label', 'bgColor'] as const) if (value[key] !== undefined && (typeof value[key] !== 'string' || !value[key]!.trim())) throw new TypeError(`Invalid minimap ${key}.`);
    for (const key of ['nodeColor', 'nodeStrokeColor', 'nodeClassName'] as const) if (value[key] !== undefined && typeof value[key] !== 'string' && typeof value[key] !== 'function') throw new TypeError(`Invalid minimap ${key}.`);
  };
  validate(options);
  let config = { ...options };
  const pannable = () => config.pannable ?? config.interactionMode !== 'vue-flow';
  const zoomable = () => config.zoomable ?? config.interactionMode !== 'vue-flow';
  const doc = host.ownerDocument;
  const view = doc.defaultView;
  if (!view) throw new Error('A browser window is required to mount the minimap.');
  const root = doc.createElement('div');
  root.className = 'graphkit-minimap';
  root.dataset.workflowNoKeys = '';
  root.tabIndex = 0;
  root.setAttribute('role', 'group');
  let customLabel = options.label;
  const updateLabel = () => {
    const actions = [pannable() ? 'arrow keys to pan' : '', zoomable() ? 'plus or minus to zoom' : ''].filter(Boolean);
    root.setAttribute('aria-label', customLabel ?? (actions.length ? `Workflow minimap. Use ${actions.join(' and ')}.` : 'Workflow minimap'));
  };
  updateLabel();
  Object.assign(root.style, { width: `${config.width ?? MAP_WIDTH}px`, height: `${config.height ?? (config.geometryMode === 'vue-flow' ? 150 : MAP_HEIGHT)}px`, maxWidth: '100%', maxHeight: '100%', overflow: 'hidden', background: config.bgColor ?? 'var(--bh-diagram-panel-bg)', color: 'var(--bh-diagram-node-title)', border: 'var(--bh-border-width-default) solid var(--bh-diagram-panel-border)', borderRadius: 'var(--bh-radius-100)', boxShadow: 'var(--graphkit-chrome-shadow, var(--bh-elevation-shadow-overlay))', touchAction: pannable() ? 'none' : 'auto' });
  const svg = doc.createElementNS(SVG, 'svg');
  const accessibilityStyle = doc.createElement('style');
  accessibilityStyle.textContent = '@media (forced-colors: active) { :where(.graphkit-minimap [data-minimap-default-stroke]) { stroke: CanvasText; } :where(.graphkit-minimap .graphkit-minimap-selected [data-minimap-default-stroke]) { stroke: Highlight; } :where(.graphkit-minimap [data-minimap-default-width]) { stroke-width: 1px; vector-effect: non-scaling-stroke; } :where(.graphkit-minimap .graphkit-minimap-selected [data-minimap-default-width]) { stroke-width: 2px; } }';
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('width', '100%'); svg.setAttribute('height', '100%');
  root.append(svg, accessibilityStyle); host.append(root);
  let state = initial;
  let bounds = { x: 0, y: 0, width: 1, height: 1 };
  let viewScale = 1; let lastPointer: { x: number; y: number } | undefined;
  let dragPointer: number | undefined; let dragVersion = 0;
  const dragTouches = new Map<number, { x: number; y: number }>();
  let destroyed = false; let revision = 0;
  const rendered = new Map<string, { group: SVGGElement; renderer: WorkflowMinimapNodeRenderer; factory: WorkflowMinimapNodeFactory }>();
  const builtinGroups = new Map<string, { group: SVGGElement; outline: SVGElement; band?: SVGPathElement }[]>();
  let previousMask: SVGPathElement | undefined; let previousViewport: SVGRectElement | undefined;
  const disposeNode = (id: string) => {
    const item = rendered.get(id); if (!item) return; rendered.delete(id);
    const failures: unknown[] = [];
    try { if (!destroyed && !root.hidden && item.group.contains(activeElement())) root.focus({ preventScroll: true }); } catch (error) { failures.push(error); }
    try { item.renderer.dispose(); } catch (error) { failures.push(error); }
    try { item.group.remove(); } catch (error) { failures.push(error); }
    if (failures.length === 1) throw failures[0];
    if (failures.length > 1) throw new AggregateError(failures, 'Minimap renderer removal failed.');
  };
  const disposeNodes = () => { const errors: unknown[] = []; for (const id of [...rendered.keys()]) try { disposeNode(id); } catch (error) { errors.push(error); } if (errors.length) throw new AggregateError(errors, 'Minimap renderer cleanup failed.'); };
  let rendering = false; let renderAgain = false;
  const activeElement = (): Element | null => { const tree = root.getRootNode(); return tree.nodeType === 11 && 'activeElement' in tree ? (tree as ShadowRoot).activeElement : doc.activeElement; };
  const moveFocusOut = () => {
    if (!root.contains(activeElement())) return;
    const canvas = root.closest<HTMLElement>('.graphkit-canvas');
    if (canvas?.isConnected && canvas.tabIndex >= 0 && !canvas.hidden) canvas.focus({ preventScroll: true });
  };
  const setHidden = (hidden: boolean) => {
    const before = revision;
    if (hidden) { endDrag(); if (destroyed || revision !== before) return false; moveFocusOut(); }
    if (destroyed || revision !== before) return false;
    root.hidden = hidden; return true;
  };

  const sizeRoot = () => {
    const width = config.width ?? MAP_WIDTH; const height = config.height ?? (config.geometryMode === 'vue-flow' ? 150 : MAP_HEIGHT);
    const canvas = host.parentElement; let scale = 1;
    if (canvas?.classList.contains('graphkit-canvas') && canvas.clientWidth > 0 && canvas.clientHeight > 0) {
      const style = view.getComputedStyle(host); const border = view.getComputedStyle(root);
      const translation = host.style.translate.trim().split(/\s+/);
      const centeredX = host.style.left === '50%' && translation[0] === '-50%';
      const centeredY = host.style.top === '50%' && translation[1] === '-50%';
      const token = view.getComputedStyle(canvas).getPropertyValue('--bh-space-100').trim(); const match = /^(\d+(?:\.\d+)?)(px|rem)$/.exec(token);
      const fontSize = parseFloat(view.getComputedStyle(doc.documentElement).fontSize) || 16;
      const gutter = match ? Number(match[1]) * (match[2] === 'rem' ? fontSize : 1) : fontSize / 2;
      const horizontal = centeredX ? gutter : parseFloat(host.style.left ? style.left : style.right) || 0;
      const vertical = centeredY ? gutter : parseFloat(host.style.top ? style.top : style.bottom) || 0;
      const borderX = (parseFloat(border.borderLeftWidth) || 0) + (parseFloat(border.borderRightWidth) || 0);
      const borderY = (parseFloat(border.borderTopWidth) || 0) + (parseFloat(border.borderBottomWidth) || 0);
      scale = Math.max(0, Math.min(1, (canvas.clientWidth - horizontal - gutter - borderX) / width, (canvas.clientHeight - vertical - gutter - borderY) / height));
    }
    root.style.width = `${width * scale}px`; root.style.height = `${height * scale}px`;
  };

  const render = () => { if (rendering) { renderAgain = true; return; } rendering = true; try { do { renderAgain = false; renderFrame(); } while (renderAgain && !destroyed); } finally { rendering = false; } };
  const renderFrame = () => {
    sizeRoot(); const frame = revision;
    const { viewport, pane } = state;
    const nodes = state.nodes.filter((node) => !node.hidden && Number.isFinite(node.position.x) && Number.isFinite(node.position.y) && Number.isFinite(node.width) && Number.isFinite(node.height) && node.width >= 0 && node.height >= 0);
    const validPane = pane.width > 0 && pane.height > 0 && Number.isFinite(pane.width) && Number.isFinite(pane.height) && Number.isFinite(viewport.zoom) && viewport.zoom > 0 && Number.isFinite(viewport.x) && Number.isFinite(viewport.y);
    if (!validPane || (nodes.length === 0 && config.geometryMode !== 'vue-flow')) { if (setHidden(true)) { disposeNodes(); builtinGroups.clear(); previousMask = undefined; previousViewport = undefined; svg.replaceChildren(); } return; }
    const visibleRect = { x: -viewport.x / viewport.zoom, y: -viewport.y / viewport.zoom, width: pane.width / viewport.zoom, height: pane.height / viewport.zoom };
    if (!Object.values(visibleRect).every(Number.isFinite)) { if (setHidden(true)) { disposeNodes(); builtinGroups.clear(); previousMask = undefined; previousViewport = undefined; svg.replaceChildren(); } return; }
    const outside = nodes.some((n) => n.width > 0 && n.height > 0 && (n.position.x < visibleRect.x || n.position.y < visibleRect.y || n.position.x + n.width > visibleRect.x + visibleRect.width || n.position.y + n.height > visibleRect.y + visibleRect.height));
    if (!setHidden((config.autoHide ?? config.geometryMode !== 'vue-flow') && !outside)) return;
    let left = visibleRect.x; let top = visibleRect.y; let right = left + visibleRect.width; let bottom = top + visibleRect.height;
    for (const n of nodes) { left = Math.min(left, n.position.x); top = Math.min(top, n.position.y); right = Math.max(right, n.position.x + n.width); bottom = Math.max(bottom, n.position.y + n.height); }
    let width = right - left; let height = bottom - top;
    const mapWidth = config.width ?? MAP_WIDTH; const mapHeight = config.height ?? (config.geometryMode === 'vue-flow' ? 150 : MAP_HEIGHT);
    viewScale = Math.max(width / mapWidth, height / mapHeight);
    if (config.geometryMode === 'vue-flow') {
      const scale = Math.max(width / mapWidth, height / mapHeight); const viewWidth = scale * mapWidth; const viewHeight = scale * mapHeight; const offset = (config.offsetScale ?? 5) * scale;
      left -= (viewWidth - width) / 2 + offset; top -= (viewHeight - height) / 2 + offset; width = viewWidth + offset * 2; height = viewHeight + offset * 2;
    } else {
      const margin = Math.max(width * .05, height * .05, 1); left -= margin; top -= margin; width += margin * 2; height += margin * 2;
      if (width / height < mapWidth / mapHeight) { const next = height * (mapWidth / mapHeight); left -= (next - width) / 2; width = next; }
      else { const next = width * (mapHeight / mapWidth); top -= (next - height) / 2; height = next; }
    }
    bounds = { x: left, y: top, width, height };
    svg.setAttribute('viewBox', `${left} ${top} ${width} ${height}`);
    const parents = new Set(state.nodes.map((n) => n.parentId).filter((id): id is string => id !== undefined));
    type BuiltinPlan = { id: string; className: string; faded: boolean; tag: 'rect' | 'path'; geometry: Record<string, string>; fill: string; stroke: string; strokeWidth: string; scaleStroke: boolean; defaultStroke: boolean; bands?: string };
    const customGroups: (SVGGElement | BuiltinPlan)[] = []; const kept = new Set<string>();
    const builtinPlans: (SVGGElement | BuiltinPlan)[] = [];
    for (const n of nodes) {
      if (config.geometryMode === 'vue-flow' && (n.width === 0 || n.height === 0)) continue;
      const selectedFactory = (config.nodeRenderers && Object.hasOwn(config.nodeRenderers, n.type ?? 'default') ? config.nodeRenderers[n.type ?? 'default'] : undefined) ?? config.nodeRenderer;
      let item = rendered.get(n.id);
      if (item && item.factory !== selectedFactory) { disposeNode(n.id); if (destroyed || revision !== frame) return; item = undefined; }
      if (!selectedFactory && !config.nodeRenderer && !config.nodeRenderers) {
        const builtinId = n.id;
        const callbackNode = (): MinimapNode => ({ ...n, position: { ...n.position }, ...(n.style ? { style: { ...n.style } } : {}), ...(Object.hasOwn(n, 'data') ? { data: copyValue(n.data, new WeakMap()) } : {}) });
        const valueFor = (setting: string | ((node: Readonly<MinimapNode>) => string | undefined) | undefined) => typeof setting === 'function' ? setting(callbackNode()) : setting;
        const classValue = valueFor(config.nodeClassName); if (destroyed) return;
        const className = ['graphkit-minimap-node', classValue ?? '', n.kind && safeKind(n.kind) ? `graphkit-minimap-kind--${n.kind}` : '', parents.has(n.id) ? 'graphkit-minimap-group' : '', n.selected ? 'graphkit-minimap-selected' : '', n.dragging ? 'graphkit-minimap-dragging' : '', state.trace && !state.trace.has(n.id) ? 'graphkit-minimap-faded' : ''].filter(Boolean).join(' ');
        const faded = !!state.trace && !state.trace.has(n.id);
        const shape = parents.has(n.id) ? 'rect' : n.shape;
        const tag = config.nodeShapeMode === 'vue-flow' ? 'rect' : 'path';
        const geometry = tag === 'rect' ? Object.fromEntries(Object.entries({ x: n.position.x, y: n.position.y, width: n.width, height: n.height, rx: config.nodeBorderRadius ?? 5, ry: config.nodeBorderRadius ?? 5 }).map(([key, value]) => [key, String(value)])) : { d: shapeOutline(shape, n.position.x, n.position.y, n.width, n.height, config.nodeBorderRadius ?? 8) };
        const nodeColor = valueFor(config.nodeColor); if (destroyed) return;
        const background = config.geometryMode === 'vue-flow' ? n.style?.background || n.style?.backgroundColor : undefined;
        const defaultFill = parents.has(n.id) ? 'var(--graphkit-group-bg, var(--bh-diagram-node-fill))' : 'var(--graphkit-minimap-node, var(--bh-diagram-node-fill))';
        const fill = config.geometryMode === 'vue-flow' ? nodeColor || background || defaultFill : nodeColor ?? defaultFill;
        const strokeValue = valueFor(config.nodeStrokeColor); if (destroyed) return;
        const stroke = strokeValue ?? (n.selected ? 'var(--graphkit-minimap-selected, var(--graphkit-accent, var(--bh-color-border-selected)))' : parents.has(n.id) ? 'var(--graphkit-group-border, var(--bh-diagram-node-border))' : 'none');
        const scaleStroke = config.nodeStrokeWidth === undefined && (n.selected === true || parents.has(n.id));
        const strokeWidth = String(config.nodeStrokeWidth ?? (n.selected ? 6 : parents.has(n.id) ? 2 : 1));
        const bands = config.nodeShapeMode === 'vue-flow' ? undefined : shapeBands(shape, n.position.x, n.position.y, n.width, n.height, 8, n.width * .2).bands;
        const plan: BuiltinPlan = { id: builtinId, className, faded, tag, geometry, fill, stroke, strokeWidth, scaleStroke, defaultStroke: strokeValue === undefined, bands };
        if (config.nodeRenderer || config.nodeRenderers) customGroups.push(plan); else builtinPlans.push(plan);
        continue;
      }
      const group = item?.group ?? doc.createElementNS(SVG, 'g');
      group.setAttribute('data-minimap-node', n.id);
      const callbackNode = (): MinimapNode => ({ ...n, position: { ...n.position }, ...(n.style ? { style: { ...n.style } } : {}), ...(Object.hasOwn(n, 'data') ? { data: copyValue(n.data, new WeakMap()) } : {}) });
      const valueFor = (setting: string | ((node: Readonly<MinimapNode>) => string | undefined) | undefined) => typeof setting === 'function' ? setting(callbackNode()) : setting;
      const classValue = valueFor(config.nodeClassName); if (destroyed) return;
      group.setAttribute('class', ['graphkit-minimap-node', classValue ?? '', n.kind && safeKind(n.kind) ? `graphkit-minimap-kind--${n.kind}` : '', parents.has(n.id) ? 'graphkit-minimap-group' : '', n.selected ? 'graphkit-minimap-selected' : '', n.dragging ? 'graphkit-minimap-dragging' : '', state.trace && !state.trace.has(n.id) ? 'graphkit-minimap-faded' : ''].filter(Boolean).join(' '));
      if (state.trace && !state.trace.has(n.id)) group.setAttribute('opacity', '0.3'); else group.removeAttribute('opacity');
      if (selectedFactory) {
        const color = valueFor(config.nodeColor); if (destroyed) return; const background = config.geometryMode === 'vue-flow' ? n.style?.background || n.style?.backgroundColor : undefined;
        const contextNode = callbackNode(); if (destroyed) return; const isParent = parents.has(n.id); const faded = !!state.trace && !state.trace.has(n.id); const defaultFill = isParent ? 'var(--graphkit-group-bg, var(--bh-diagram-node-fill))' : 'var(--graphkit-minimap-node, var(--bh-diagram-node-fill))'; const contextColor = config.geometryMode === 'vue-flow' ? color || background || defaultFill : color ?? defaultFill;
        const strokeColor = valueFor(config.nodeStrokeColor) ?? (n.selected ? 'var(--graphkit-minimap-selected, var(--graphkit-accent, var(--bh-color-border-selected)))' : isParent ? 'var(--graphkit-group-border, var(--bh-diagram-node-border))' : 'none'); if (destroyed) return;
        const context: WorkflowMinimapNodeContext = { node: contextNode, isParent, faded, color: contextColor, strokeColor, strokeWidth: config.nodeStrokeWidth ?? (n.selected ? 6 : isParent ? 2 : 1), borderRadius: config.nodeBorderRadius ?? (config.nodeShapeMode === 'vue-flow' ? 5 : 8) };
        if (item) item.renderer.update(context);
        else { const factory = selectedFactory; const renderer = factory(group, context); if (!renderer || typeof renderer.update !== 'function' || typeof renderer.dispose !== 'function') { if (renderer && typeof renderer.dispose === 'function') renderer.dispose(); throw new TypeError('Minimap renderer must provide update and dispose.'); } if (destroyed || revision !== frame) { renderer.dispose(); return; } item = { group, renderer, factory }; rendered.set(n.id, item); }
        if (destroyed || revision !== frame) return; kept.add(n.id); customGroups.push(group); continue;
      }
      const shape = parents.has(n.id) ? 'rect' : n.shape;
      group.setAttribute('aria-hidden', 'true');
      const outline = doc.createElementNS(SVG, config.nodeShapeMode === 'vue-flow' ? 'rect' : 'path');
      if (config.nodeShapeMode === 'vue-flow') {
        for (const [key, value] of Object.entries({ x: n.position.x, y: n.position.y, width: n.width, height: n.height, rx: config.nodeBorderRadius ?? 5, ry: config.nodeBorderRadius ?? 5 })) outline.setAttribute(key, String(value));
      } else outline.setAttribute('d', shapeOutline(shape, n.position.x, n.position.y, n.width, n.height, config.nodeBorderRadius ?? 8));
      const nodeColor = valueFor(config.nodeColor); if (destroyed) return;
      const sourceBackground = config.geometryMode === 'vue-flow' ? n.style?.background || n.style?.backgroundColor : undefined;
      const defaultFill = parents.has(n.id) ? 'var(--graphkit-group-bg, var(--bh-diagram-node-fill))' : 'var(--graphkit-minimap-node, var(--bh-diagram-node-fill))';
      outline.setAttribute('fill', config.geometryMode === 'vue-flow' ? nodeColor || sourceBackground || defaultFill : nodeColor ?? defaultFill);
      const strokeColor = valueFor(config.nodeStrokeColor); if (destroyed) return;
      outline.setAttribute('stroke', strokeColor ?? (n.selected ? 'var(--graphkit-minimap-selected, var(--graphkit-accent, var(--bh-color-border-selected)))' : parents.has(n.id) ? 'var(--graphkit-group-border, var(--bh-diagram-node-border))' : 'none'));
      if (strokeColor === undefined) outline.setAttribute('data-minimap-default-stroke', '');
      if (config.nodeStrokeWidth === undefined) outline.setAttribute('data-minimap-default-width', '');
      outline.setAttribute('stroke-width', String(config.nodeStrokeWidth ?? (n.selected ? 6 : parents.has(n.id) ? 2 : 1)));
      if (config.nodeStrokeWidth !== undefined || (!n.selected && !parents.has(n.id))) outline.setAttribute('vector-effect', 'non-scaling-stroke');
      group.append(outline);
      const bands = config.nodeShapeMode === 'vue-flow' ? undefined : shapeBands(shape, n.position.x, n.position.y, n.width, n.height, 8, n.width * .2).bands;
      if (bands) { const band = doc.createElementNS(SVG, 'path'); band.setAttribute('d', bands); band.setAttribute('fill', 'var(--graphkit-chrome-bg, var(--bh-color-surface-subtle))'); band.setAttribute('opacity', '0.55'); band.setAttribute('pointer-events', 'none'); group.append(band); }
      if (config.nodeRenderer || config.nodeRenderers) customGroups.push(group); else builtinPlans.push(group);
    }
    const radius = Math.min(config.maskBorderRadius ?? 0, visibleRect.width / 2, visibleRect.height / 2);
    const hole = radius ? `M${visibleRect.x + radius} ${visibleRect.y}H${visibleRect.x + visibleRect.width - radius}Q${visibleRect.x + visibleRect.width} ${visibleRect.y} ${visibleRect.x + visibleRect.width} ${visibleRect.y + radius}V${visibleRect.y + visibleRect.height - radius}Q${visibleRect.x + visibleRect.width} ${visibleRect.y + visibleRect.height} ${visibleRect.x + visibleRect.width - radius} ${visibleRect.y + visibleRect.height}H${visibleRect.x + radius}Q${visibleRect.x} ${visibleRect.y + visibleRect.height} ${visibleRect.x} ${visibleRect.y + visibleRect.height - radius}V${visibleRect.y + radius}Q${visibleRect.x} ${visibleRect.y} ${visibleRect.x + radius} ${visibleRect.y}z` : `M${visibleRect.x} ${visibleRect.y}v${visibleRect.height}h${visibleRect.width}v${-visibleRect.height}z`;
    for (const id of [...rendered.keys()]) if (!kept.has(id)) { disposeNode(id); if (destroyed || revision !== frame) return; }
    const mask = previousMask?.parentNode === svg ? previousMask : doc.createElementNS(SVG, 'path');
    const viewportRect = previousViewport?.parentNode === svg ? previousViewport : doc.createElementNS(SVG, 'rect');
    const syncOverlay = (element: SVGElement, attributes: Record<string, string>) => {
      for (const attribute of [...element.attributes]) if (!Object.hasOwn(attributes, attribute.name)) element.removeAttribute(attribute.name);
      for (const child of [...element.childNodes]) child.remove();
      for (const [key, value] of Object.entries(attributes)) if (element.getAttribute(key) !== value) element.setAttribute(key, value);
    };
    syncOverlay(mask, { 'data-minimap-mask': '', 'aria-hidden': 'true', d: `M${left} ${top}h${width}v${height}h${-width}z ${hole}`, fill: config.maskColor ?? 'var(--graphkit-minimap-mask, var(--bh-color-surface-scrim))', 'fill-rule': 'evenodd', 'pointer-events': 'none' });
    syncOverlay(viewportRect, { ...Object.fromEntries(Object.entries(visibleRect).map(([key, value]) => [key, String(value)])), fill: 'none', stroke: config.maskStrokeColor ?? 'var(--bh-color-border-focus)', ...(config.maskStrokeWidth !== undefined && { 'stroke-width': String(config.maskStrokeWidth) }), ...(radius ? { rx: String(radius), ry: String(radius) } : {}), 'vector-effect': 'non-scaling-stroke', 'pointer-events': 'none', 'data-minimap-viewport': '', 'aria-hidden': 'true' });
    previousMask = mask; previousViewport = viewportRect;
    const applyBuiltin = (plan: BuiltinPlan, existing?: { group: SVGGElement; outline: SVGElement; band?: SVGPathElement }) => {
      let item = existing?.group.parentNode === svg ? existing : undefined;
      if (!item) { const group = doc.createElementNS(SVG, 'g'); const outline = doc.createElementNS(SVG, plan.tag); group.append(outline); item = { group, outline }; }
      if (item.outline.localName !== plan.tag) { const outline = doc.createElementNS(SVG, plan.tag); item.outline.replaceWith(outline); item.outline = outline; }
      const { group, outline } = item;
      if (group.firstChild !== outline) group.insertBefore(outline, group.firstChild);
      if (item.band && item.band.parentNode !== group) group.append(item.band);
      for (const attr of [...group.attributes]) if (!['data-minimap-node', 'class', 'aria-hidden', 'opacity'].includes(attr.name)) group.removeAttribute(attr.name);
      for (const attr of [...outline.attributes]) if (!['d', 'x', 'y', 'width', 'height', 'rx', 'ry', 'fill', 'stroke', 'stroke-width', 'vector-effect', 'data-minimap-default-stroke', 'data-minimap-default-width'].includes(attr.name)) outline.removeAttribute(attr.name);
      for (const child of [...group.childNodes]) if (child !== outline && child !== item.band) child.remove();
      for (const child of [...outline.childNodes]) child.remove();
      const setAttribute = (element: Element, key: string, value: string) => { if (element.getAttribute(key) !== value) element.setAttribute(key, value); };
      setAttribute(group, 'data-minimap-node', plan.id); setAttribute(group, 'class', plan.className); setAttribute(group, 'aria-hidden', 'true');
      if (plan.faded) setAttribute(group, 'opacity', '0.3'); else group.removeAttribute('opacity');
      for (const key of ['d', 'x', 'y', 'width', 'height', 'rx', 'ry']) if (!(key in plan.geometry)) outline.removeAttribute(key);
      for (const [key, value] of Object.entries(plan.geometry)) setAttribute(outline, key, value);
      setAttribute(outline, 'fill', plan.fill); setAttribute(outline, 'stroke', plan.stroke); setAttribute(outline, 'stroke-width', plan.strokeWidth);
      if (plan.defaultStroke) setAttribute(outline, 'data-minimap-default-stroke', ''); else outline.removeAttribute('data-minimap-default-stroke');
      if (config.nodeStrokeWidth === undefined) setAttribute(outline, 'data-minimap-default-width', ''); else outline.removeAttribute('data-minimap-default-width');
      if (plan.scaleStroke) outline.removeAttribute('vector-effect'); else setAttribute(outline, 'vector-effect', 'non-scaling-stroke');
      if (plan.bands) { if (!item.band) { item.band = doc.createElementNS(SVG, 'path'); group.append(item.band); } for (const attr of [...item.band.attributes]) if (attr.name !== 'd' && attr.name !== 'fill' && attr.name !== 'opacity' && attr.name !== 'pointer-events') item.band.removeAttribute(attr.name); for (const child of [...item.band.childNodes]) child.remove(); setAttribute(item.band, 'd', plan.bands); setAttribute(item.band, 'fill', 'var(--graphkit-chrome-bg, var(--bh-color-surface-subtle))'); setAttribute(item.band, 'opacity', '0.55'); setAttribute(item.band, 'pointer-events', 'none'); }
      else { item.band?.remove(); item.band = undefined; }
      return item;
    };
    if (config.nodeRenderer || config.nodeRenderers) {
      builtinGroups.clear();
      let cursor = svg.firstChild; for (const entry of customGroups) { const group = 'tag' in entry ? applyBuiltin(entry).group : entry; if (group === cursor) cursor = cursor.nextSibling; else svg.insertBefore(group, cursor); }
      for (const overlay of [mask, viewportRect]) { if (overlay === cursor) cursor = cursor.nextSibling; else svg.insertBefore(overlay, cursor); }
      while (cursor) { const next = cursor.nextSibling; svg.removeChild(cursor); cursor = next; }
    } else {
      const nextGroups = new Map<string, { group: SVGGElement; outline: SVGElement; band?: SVGPathElement }[]>();
      const ordered: SVGGElement[] = [];
      for (const plan of builtinPlans) {
        if (!('tag' in plan)) { ordered.push(plan); continue; }
        const items = nextGroups.get(plan.id) ?? []; const previous = builtinGroups.get(plan.id)?.[items.length];
        const item = applyBuiltin(plan, previous);
        const { group } = item;
        items.push(item); nextGroups.set(plan.id, items); ordered.push(group);
      }
      builtinGroups.clear(); for (const [id, items] of nextGroups) builtinGroups.set(id, items);
      let cursor = svg.firstChild; for (const group of ordered) { if (group === cursor) cursor = cursor.nextSibling; else svg.insertBefore(group, cursor); }
      for (const overlay of [mask, viewportRect]) { if (overlay === cursor) cursor = cursor.nextSibling; else svg.insertBefore(overlay, cursor); }
      while (cursor) { const next = cursor.nextSibling; svg.removeChild(cursor); cursor = next; }
    }
    if (kept.size) { svg.removeAttribute('aria-hidden'); svg.setAttribute('role', 'presentation'); }
    else { svg.setAttribute('aria-hidden', 'true'); svg.removeAttribute('role'); }
  };
  const point = (event: MouseEvent) => {
    // D9: the SVG screen CTM composes viewBox, preserveAspectRatio and every ancestor transform (rotation and skew too).
    const mapped = minimapClickPosition(svg, event); if (mapped) return mapped;
    if (svg.getScreenCTM?.()) return null; // rendered but non-invertible: ignore the input
    const rect = svg.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    if (config.geometryMode === 'vue-flow') { const scale = Math.min(rect.width / bounds.width, rect.height / bounds.height); if (!(scale > 0 && Number.isFinite(scale))) return null; return { x: bounds.x + (event.clientX - rect.left - (rect.width - bounds.width * scale) / 2) / scale, y: bounds.y + (event.clientY - rect.top - (rect.height - bounds.height * scale) / 2) / scale }; }
    return { x: bounds.x + (event.clientX - rect.left) * bounds.width / rect.width, y: bounds.y + (event.clientY - rect.top) * bounds.height / rect.height };
  };
  const center = (x: number, y: number, zoom = state.viewport.zoom) => {
    if (!(Number.isFinite(zoom) && zoom > 0 && Number.isFinite(x) && Number.isFinite(y))) return;
    const next = { x: centeredViewportOffset(state.pane.width, x, zoom), y: centeredViewportOffset(state.pane.height, y, zoom), zoom };
    if ([next.x, next.y].every(Number.isFinite)) options.onViewportChange(next);
  };
  const failDrag = (attempt: number, error: unknown): never => {
    if (attempt === dragVersion) try { endDrag(); } catch (cleanup) { throw new AggregateError([error, cleanup], 'Minimap gesture and cleanup failed.'); }
    throw error;
  };
  const interactiveTarget = (event: Event, pointer: boolean, wheel = false) => {
    const path = event.composedPath(); const rootIndex = path.indexOf(root);
    const selector = `input,textarea,select,option,button,a[href],area[href],summary,label,audio[controls],video[controls],[contenteditable]:not([contenteditable="false"]),[data-workflow-no-keys],.nokey`;
    return rootIndex >= 0 && path.slice(0, rootIndex).some(item => item instanceof view.Element && (matchesWorkflowControl(item, selector) || (pointer && item.classList.contains('nopan')) || (wheel && item.classList.contains('nowheel'))));
  };
  const pointerDown = (event: PointerEvent) => {
    if (event.defaultPrevented || !pannable() || event.button !== 0 || interactiveTarget(event, true)) return;
    if (dragPointer !== undefined) {
      if (config.interactionMode !== 'vue-flow' || event.pointerType !== 'touch' || !dragTouches.has(dragPointer) || dragTouches.has(event.pointerId)) return;
      const attempt = dragVersion;
      try { dragTouches.set(event.pointerId, { x: event.clientX, y: event.clientY }); root.setPointerCapture?.(event.pointerId); event.preventDefault(); }
      catch (error) { failDrag(attempt, error); }
      return;
    }
    if (event.pointerType === 'touch' && event.isPrimary === false) return;
    const p = point(event); if (!p) return; const attempt = ++dragVersion; dragPointer = event.pointerId; lastPointer = { x:event.clientX, y:event.clientY };
    try {
      if (config.interactionMode === 'vue-flow' && event.pointerType === 'touch') dragTouches.set(event.pointerId, { ...lastPointer });
      root.setPointerCapture?.(event.pointerId); if (config.interactionMode !== 'vue-flow') center(p.x, p.y); event.preventDefault();
    } catch (error) { failDrag(attempt, error); }
  };
  const pointerMove = (event: PointerEvent) => {
    if (dragTouches.has(event.pointerId)) dragTouches.set(event.pointerId, { x: event.clientX, y: event.clientY });
    else if (dragPointer !== event.pointerId) return;
    const attempt = dragVersion;
    try {
      if (config.interactionMode === 'vue-flow' && lastPointer) {
        const current = dragTouches.get(dragPointer!) ?? { x: event.clientX, y: event.clientY };
        let dx = current.x - lastPointer.x, dy = current.y - lastPointer.y; lastPointer = { ...current };
        // D9: under a rotated or skewed host the client delta goes through the inverse screen CTM into user units, then
        // into the SVG's untransformed CSS px (viewBox meet scale). An axis-aligned CTM keeps the AABB formula, exact there.
        const ctm = svg.getScreenCTM?.(); let local: { width: number; height: number } | undefined;
        if (ctm) {
          const det = ctm.a * ctm.d - ctm.b * ctm.c; if (!(Math.abs(det) > 1e-12) || !Number.isFinite(det)) return;
          const box = svg.viewBox.baseVal; const meet = box && box.width > 0 && box.height > 0 ? Math.min(svg.clientWidth / box.width, svg.clientHeight / box.height) : 0;
          if ((ctm.b !== 0 || ctm.c !== 0) && meet > 0) { const ux = (ctm.d * dx - ctm.c * dy) / det, uy = (ctm.a * dy - ctm.b * dx) / det; dx = ux * meet; dy = uy * meet; local = { width: svg.clientWidth, height: svg.clientHeight }; }
        }
        const zoom=state.viewport.zoom;const rect=local ?? svg.getBoundingClientRect();const nominalWidth=config.width ?? MAP_WIDTH;const nominalHeight=config.height ?? (config.geometryMode === 'vue-flow' ? 150 : MAP_HEIGHT);const displayedScale=rect.width > 0 && rect.height > 0 ? Math.min(rect.width / nominalWidth, rect.height / nominalHeight) : 1;const scale=viewScale / displayedScale * Math.max(zoom,Math.log(zoom))*(config.inversePan?-1:1);const x=state.viewport.x-dx*scale,y=state.viewport.y-dy*scale;if ([x,y,zoom].every(Number.isFinite)) options.onViewportChange({x,y,zoom});return;
      }
      const p = point(event); if (p) center(p.x, p.y);
    } catch (error) { failDrag(attempt, error); }
  };
  const endDrag = () => {
    const ids = new Set(dragTouches.keys()); if (dragPointer !== undefined) ids.add(dragPointer);
    const attempt = ++dragVersion; dragPointer = undefined; lastPointer = undefined; dragTouches.clear();
    const failures: unknown[] = [];
    for (const id of ids) {
      // A capture release may synchronously start a replacement gesture.
      if (dragVersion !== attempt && (dragPointer === id || dragTouches.has(id))) continue;
      try { if (root.hasPointerCapture?.(id)) root.releasePointerCapture(id); } catch (error) { failures.push(error); }
    }
    if (failures.length === 1) throw failures[0]; if (failures.length) throw new AggregateError(failures, 'Minimap pointer release failed.');
  };
  const pointerEnd = (event: PointerEvent) => {
    if (dragTouches.has(event.pointerId)) {
      dragVersion++; dragTouches.delete(event.pointerId);
      if (dragPointer === event.pointerId) {
        dragPointer = dragTouches.keys().next().value;
        lastPointer = dragPointer === undefined ? undefined : { ...dragTouches.get(dragPointer)! };
      }
      if (root.hasPointerCapture?.(event.pointerId)) root.releasePointerCapture(event.pointerId);
      if (dragPointer === undefined) lastPointer = undefined;
    } else if (dragPointer === event.pointerId) endDrag();
  };
  const wheel = (event: WheelEvent) => { if (event.defaultPrevented || event.deltaY === 0 || !zoomable() || interactiveTarget(event, false, true)) return; if (config.interactionMode === 'vue-flow') { const factor=event.ctrlKey && /Mac/.test(view.navigator.userAgent)?10:1; const delta=-event.deltaY*(event.deltaMode===1?.05:event.deltaMode?1:.002)*(config.zoomStep??1)*factor;const viewport=state.viewport; const zoom=viewport.zoom*2**delta;center((state.pane.width/2-viewport.x)/viewport.zoom,(state.pane.height/2-viewport.y)/viewport.zoom,zoom); event.preventDefault();event.stopPropagation();return; } const p = point(event); if (!p) return; const zoom = state.viewport.zoom * Math.exp(-event.deltaY * .001); center(p.x, p.y, zoom); event.preventDefault(); event.stopPropagation(); };
  const key = (event: KeyboardEvent) => {
    if (event.defaultPrevented || event.isComposing || event.ctrlKey || event.metaKey || event.altKey || typeof event.key !== 'string') return;
    // Custom minimap content can own keyboard input, including across open shadow roots.
    if (interactiveTarget(event, false)) return;
    const { pane, viewport } = state;
    const centerX = (pane.width / 2 - viewport.x) / viewport.zoom; const centerY = (pane.height / 2 - viewport.y) / viewport.zoom;
    const stepX = pane.width / viewport.zoom * .1; const stepY = pane.height / viewport.zoom * .1;
    if (!pannable() && event.key.startsWith('Arrow')) return;
    if (!zoomable() && ['+', '=', '-'].includes(event.key)) return;
    switch (event.key) {
      case 'ArrowLeft': center(centerX - stepX, centerY); break;
      case 'ArrowRight': center(centerX + stepX, centerY); break;
      case 'ArrowUp': center(centerX, centerY - stepY); break;
      case 'ArrowDown': center(centerX, centerY + stepY); break;
      case '+': case '=': center(centerX, centerY, viewport.zoom * 1.2); break;
      case '-': center(centerX, centerY, viewport.zoom / 1.2); break;
      default: return;
    }
    event.preventDefault(); event.stopPropagation();
  };
  const click = (event: MouseEvent) => { if (destroyed || !config.onClick) return; const position = minimapClickPosition(svg, event); if (position) config.onClick({ nativeEvent: event, position }); };
  svg.addEventListener('click', click);
  root.addEventListener('pointerdown', pointerDown); root.addEventListener('pointermove', pointerMove); root.addEventListener('pointerup', pointerEnd); root.addEventListener('pointercancel', pointerEnd); root.addEventListener('lostpointercapture', pointerEnd); root.addEventListener('wheel', wheel, { passive: false }); root.addEventListener('keydown', key);
  try { render(); } catch (error) { try { disposeNodes(); } catch (cleanup) { throw new AggregateError([error, cleanup], 'Minimap render and cleanup failed.'); } finally { root.remove(); } throw error; }
  return {
    update(next) { if (destroyed) throw new Error('Minimap has been destroyed.'); revision++; state = next; render(); },
    setLabel(label) { if (destroyed) throw new Error('Minimap has been destroyed.'); customLabel = label; updateLabel(); },
    setOptions(update) {
      if (destroyed) throw new Error('Minimap has been destroyed.');
      if (!update || typeof update !== 'object' || Array.isArray(update)) throw new TypeError('Invalid minimap options.');
      const next = { ...config, ...Object.fromEntries(Object.entries(update).filter(([, value]) => value !== undefined)) }; validate(next); revision++; const previousMode=config.interactionMode ?? 'legacy';config = next;
      if (!pannable() || previousMode !== (config.interactionMode ?? 'legacy')) endDrag();
      if (update.label !== undefined) customLabel = update.label;
      root.style.background = config.bgColor ?? 'var(--bh-diagram-panel-bg)';
      sizeRoot();
      root.style.touchAction = pannable() ? 'none' : 'auto';
      updateLabel();
      render();
    },
    destroy() {
      if (destroyed) return; destroyed = true; revision++;
      const failures: unknown[] = [];
      const attempt = (cleanup: () => void) => { try { cleanup(); } catch (error) { failures.push(error); } };
      attempt(moveFocusOut); attempt(endDrag);
      attempt(() => svg.removeEventListener('click', click));
      attempt(() => root.removeEventListener('pointerdown', pointerDown));
      attempt(() => root.removeEventListener('pointermove', pointerMove));
      attempt(() => root.removeEventListener('pointerup', pointerEnd));
      attempt(() => root.removeEventListener('pointercancel', pointerEnd));
      attempt(() => root.removeEventListener('lostpointercapture', pointerEnd));
      attempt(() => root.removeEventListener('wheel', wheel));
      attempt(() => root.removeEventListener('keydown', key));
      attempt(disposeNodes); previousMask = undefined; previousViewport = undefined; attempt(() => root.remove());
      if (failures.length === 1) throw failures[0];
      if (failures.length > 1) throw new AggregateError(failures, 'Minimap cleanup failed.');
    },
  };
}
