export type WorkflowCanvasCorner = { horizontal: 'left' | 'right'; vertical: 'top' | 'bottom'; x: number; y: number };
/** x and y are edge offsets; an axis positioned at center ignores its offset. */
export type WorkflowCanvasPlacement = { horizontal: 'left' | 'center' | 'right'; vertical: 'top' | 'center' | 'bottom'; x: number; y: number };
export interface WorkflowCanvasPartOptions { visible?: boolean; placement?: Partial<WorkflowCanvasPlacement> }
/** Visibility permits the part to appear; host-owned state still controls whether it is open. */
export interface WorkflowCanvasVisibilityOptions { visible?: boolean }
export interface WorkflowCanvasBackgroundOptions {
  pattern?: 'none' | 'dots' | 'lines' | 'cross';
  /** Host suffix, encoded and scoped to this background instance. */
  id?: string;
  patternClassName?: string;
  /** Background fill independently of the pattern color. */
  bgColor?: string;
  /** Grid interval in flow units, either shared or [horizontal, vertical]. */
  spacing?: number | readonly [number, number];
  /** Vue Flow anchoring subtracts offset and centers lines/crosses at the flow origin. */
  anchor?: 'legacy' | 'vue-flow';
  /** Screen-pixel stroke width in Vue Flow anchoring; legacy patterns retain their existing stroke. */
  lineWidth?: number;
  /** Offset the background fill rectangle in screen coordinates. */
  x?: number;
  y?: number;
  size?: number;
  offset?: { x?: number; y?: number };
  color?: string;
  opacity?: number;
}
/** Background slot renderers own only the supplied detached SVG container. */
export interface WorkflowBackgroundRendererContext {
  readonly patternId: string;
  readonly viewport: Readonly<{ x: number; y: number; zoom: number }>;
  readonly background: Readonly<WorkflowCanvasComposition['background']>;
}
export type WorkflowBackgroundRenderer = (container: SVGGElement, context: WorkflowBackgroundRendererContext) => { update(context: WorkflowBackgroundRendererContext): void; dispose(): void };
export interface WorkflowBackgroundRenderers {
  /** Replaces the pattern element; host must create a pattern with context.patternId. */
  patternContainer?: WorkflowBackgroundRenderer;
  /** Replaces the default pattern shape. Ignored while patternContainer is supplied. */
  pattern?: WorkflowBackgroundRenderer;
  /** Adds SVG content after the background fill rectangle. */
  overlay?: WorkflowBackgroundRenderer;
}
export interface WorkflowCanvasLabels {
  canvas: string; nodes: string; connections: string;
  legend: string; zoomOut: string; zoomIn: string; fitView: string; back: string;
}
export interface WorkflowCanvasCompositionOptions {
  controls?: WorkflowCanvasPartOptions;
  minimap?: WorkflowCanvasPartOptions;
  legend?: WorkflowCanvasPartOptions;
  find?: WorkflowCanvasVisibilityOptions;
  trace?: WorkflowCanvasVisibilityOptions;
  help?: WorkflowCanvasVisibilityOptions;
  /** Visibility permits a host-configured detail panel to appear. */
  panel?: WorkflowCanvasVisibilityOptions;
  /** Status is shown only when the host also configures a status view. */
  status?: WorkflowCanvasVisibilityOptions;
  labels?: Partial<WorkflowCanvasLabels>;
  background?: WorkflowCanvasBackgroundOptions;
}
export interface WorkflowCanvasComposition {
  controls: { visible: boolean; placement: WorkflowCanvasPlacement };
  minimap: { visible: boolean; placement: WorkflowCanvasPlacement };
  legend: { visible: boolean; placement: WorkflowCanvasPlacement };
  find: { visible: boolean };
  trace: { visible: boolean };
  help: { visible: boolean };
  panel: { visible: boolean };
  status: { visible: boolean };
  labels: WorkflowCanvasLabels;
  /** `sizeIsDefault` keeps variant-specific default sizing across partial updates. */
  background: Omit<Required<WorkflowCanvasBackgroundOptions>, 'offset'> & { offset: { x: number; y: number }; sizeIsDefault: boolean };
}
const defaults: WorkflowCanvasLabels = { canvas: 'Workflow canvas', nodes: 'Workflow nodes', connections: 'Workflow connections', legend: 'Legend', zoomOut: 'Zoom out', zoomIn: 'Zoom in', fitView: 'Fit view', back: 'Back' };

/** Validates and copies all options; absent values preserve the canvas's existing appearance. */
export function resolveWorkflowCanvasComposition(options: WorkflowCanvasCompositionOptions = {}): WorkflowCanvasComposition {
  const part = (value: WorkflowCanvasPartOptions | undefined, placement: WorkflowCanvasPlacement) => {
    const resolved = { ...placement, ...value?.placement }; const visible = value?.visible ?? true;
    if (typeof visible !== 'boolean' || !['left', 'center', 'right'].includes(resolved.horizontal) || !['top', 'center', 'bottom'].includes(resolved.vertical) || (resolved.horizontal === 'center' && resolved.vertical === 'center') || !Number.isFinite(resolved.x) || !Number.isFinite(resolved.y) || resolved.x < 0 || resolved.y < 0) throw new TypeError('Invalid canvas part placement or visibility.');
    return { visible, placement: resolved };
  };
  const visibility = (value: WorkflowCanvasVisibilityOptions | undefined) => {
    if (value !== undefined && (!value || typeof value !== 'object' || Array.isArray(value))) throw new TypeError('Invalid canvas part visibility.');
    const visible = value?.visible === undefined ? true : value.visible;
    if (typeof visible !== 'boolean') throw new TypeError('Invalid canvas part visibility.');
    return { visible };
  };
  const labels = { ...defaults, ...options.labels };
  if (Object.values(labels).some(value => typeof value !== 'string' || !value.trim())) throw new TypeError('Canvas labels must be nonempty strings.');
  const inputSpacing = options.background?.spacing ?? 20;
  const spacing = Array.isArray(inputSpacing) ? [...inputSpacing] as [number, number] : inputSpacing as number;
  const inputBackground = options.background as (WorkflowCanvasBackgroundOptions & { sizeIsDefault?: boolean }) | undefined;
  const anchor = inputBackground?.anchor ?? 'legacy'; const pattern = inputBackground?.pattern ?? 'none';
  const sizeIsDefault = inputBackground?.sizeIsDefault ?? (inputBackground?.size === undefined || (anchor === 'vue-flow' && inputBackground.size === 0));
  const size = sizeIsDefault ? (anchor === 'vue-flow' && pattern === 'cross' ? 6 : 1) : inputBackground!.size!;
  const background = { pattern, id: inputBackground?.id ?? '', patternClassName: inputBackground?.patternClassName ?? '', bgColor: inputBackground?.bgColor ?? '', spacing, anchor, lineWidth: options.background?.lineWidth ?? 1, x: options.background?.x ?? 0, y: options.background?.y ?? 0, size, sizeIsDefault, offset: { x: options.background?.offset?.x ?? 0, y: options.background?.offset?.y ?? 0 }, color: options.background?.color ?? 'var(--bh-diagram-node-border)', opacity: options.background?.opacity ?? 1 };
  if (typeof background.id !== 'string' || typeof background.patternClassName !== 'string' || typeof background.bgColor !== 'string' || !['none', 'dots', 'lines', 'cross'].includes(background.pattern) || !(typeof background.spacing === 'number' ? Number.isFinite(background.spacing) && (background.anchor === 'vue-flow' ? background.spacing >= 0 : background.spacing > 0) : Array.isArray(background.spacing) && background.spacing.length === 2 && background.spacing.every(value => Number.isFinite(value) && (background.anchor === 'vue-flow' ? value >= 0 : value > 0))) || !['legacy', 'vue-flow'].includes(background.anchor) || !Number.isFinite(background.lineWidth) || background.lineWidth < 0 || !Number.isFinite(background.size) || background.size <= 0 || !Number.isFinite(background.x) || !Number.isFinite(background.y) || !Number.isFinite(background.offset.x) || !Number.isFinite(background.offset.y) || typeof background.color !== 'string' || !background.color.trim() || !Number.isFinite(background.opacity) || background.opacity < 0 || background.opacity > 1) throw new TypeError('Invalid canvas background.');
  return { controls: part(options.controls, { horizontal: 'right', vertical: 'bottom', x: 8, y: 8 }), minimap: part(options.minimap, { horizontal: 'right', vertical: 'bottom', x: 8, y: 44 }), legend: part(options.legend, { horizontal: 'left', vertical: 'bottom', x: 8, y: 8 }), find: visibility(options.find), trace: visibility(options.trace), help: visibility(options.help), panel: visibility(options.panel), status: visibility(options.status), labels, background };
}

/**
 * Merge a partial runtime update into a resolved composition. Undefined means unchanged;
 * explicit invalid values are rejected before a new detached composition is returned.
 * The caller can apply the result atomically after all host-side preparation succeeds.
 */
export function mergeWorkflowCanvasComposition(current: WorkflowCanvasComposition, update: WorkflowCanvasCompositionOptions): WorkflowCanvasComposition {
  const record = (value: unknown, name: string): Record<string, unknown> => {
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new TypeError(`Invalid ${name}.`);
    return value as Record<string, unknown>;
  };
  const provided = (value: unknown, name: string): Record<string, unknown> => {
    if (value === undefined) return {};
    const entries = Object.entries(record(value, name)).filter(([, item]) => item !== undefined);
    if (entries.some(([, item]) => item === null)) throw new TypeError(`Invalid ${name}.`);
    return Object.fromEntries(entries);
  };
  const base = resolveWorkflowCanvasComposition(current);
  const patch = record(update, 'composition update');
  const part = (name: 'controls' | 'minimap' | 'legend') => {
    const next = provided(patch[name], name); const placement = provided(next.placement, `${name} placement`);
    return { ...base[name], ...next, placement: { ...base[name].placement, ...placement } } as WorkflowCanvasPartOptions;
  };
  const visibility = (name: 'find' | 'trace' | 'help' | 'panel' | 'status') => ({ ...base[name], ...provided(patch[name], name) });
  const labels = provided(patch.labels, 'labels');
  const background = provided(patch.background, 'background');
  const offset = provided(background.offset, 'background offset');
  return resolveWorkflowCanvasComposition({ controls: part('controls'), minimap: part('minimap'), legend: part('legend'), find: visibility('find'), trace: visibility('trace'), help: visibility('help'), panel: visibility('panel'), status: visibility('status'), labels: { ...base.labels, ...labels }, background: { ...base.background, ...background, sizeIsDefault: background.size === undefined ? base.background.sizeIsDefault : (background.anchor ?? base.background.anchor) === 'vue-flow' && background.size === 0, offset: { ...base.background.offset, ...offset } } as WorkflowCanvasBackgroundOptions });
}

/** Clear all four sides when repositioning an existing part. */
export function workflowCanvasPlacementStyle(placement: WorkflowCanvasPlacement): { position: 'absolute'; left: string; right: string; top: string; bottom: string; translate?: string } {
  const checked = resolveWorkflowCanvasComposition({ controls: { placement } }).controls.placement;
  return { position: 'absolute', left: checked.horizontal === 'center' ? '50%' : checked.horizontal === 'left' ? `${checked.x}px` : '', right: checked.horizontal === 'right' ? `${checked.x}px` : '', top: checked.vertical === 'center' ? '50%' : checked.vertical === 'top' ? `${checked.y}px` : '', bottom: checked.vertical === 'bottom' ? `${checked.y}px` : '', ...(checked.horizontal === 'center' ? { translate: '-50% 0' } : checked.vertical === 'center' ? { translate: '0 -50%' } : {}) };
}

/** Apply placement and clear centering when moving back to a corner. */
export function applyWorkflowCanvasPlacement(element: HTMLElement, placement: WorkflowCanvasPlacement): void {
  const style = workflowCanvasPlacementStyle(placement);
  element.style.translate = style.translate ?? '';
  Object.assign(element.style, style);
}

let backgroundSequence = 0;
/** Create an independent, pointer-transparent SVG background; caller owns mounting and disposal. */
export function createWorkflowCanvasBackground(doc: Document, options: WorkflowCanvasBackgroundOptions = {}, initialRenderers: WorkflowBackgroundRenderers = {}): {
  readonly element: SVGSVGElement;
  update(viewport: { x: number; y: number; zoom: number }): void;
  /** Replace background settings; unspecified fields return to defaults. */
  setOptions(options: WorkflowCanvasBackgroundOptions): void;
  setRenderers(renderers: WorkflowBackgroundRenderers): void;
  destroy(): void;
} {
  let config = resolveWorkflowCanvasComposition({ background: options }).background;
  let disposed = false; let revision = 0;
  type Slot = { container: SVGGElement; handle: ReturnType<WorkflowBackgroundRenderer> };
  let slots: { patternContainer?: Slot; pattern?: Slot; overlay?: Slot } = {};
  const ns = 'http://www.w3.org/2000/svg';
  const svg = doc.createElementNS(ns, 'svg'); svg.setAttribute('aria-hidden', 'true');
  Object.assign(svg.style, { position: 'absolute', inset: '0', width: '100%', height: '100%', pointerEvents: 'none' });
  const defs = doc.createElementNS(ns, 'defs'); const pattern = doc.createElementNS(ns, 'pattern'); let prefix = `workflow-background-${++backgroundSequence}`;
  const encodedId = (value: string) => Array.from(value, char => /[A-Za-z0-9-]/.test(char) ? char : `_u${char.codePointAt(0)!.toString(16)}_`).join('');
  const updateId = () => {
    const suffix = config.id ? `-${encodedId(config.id)}` : '';
    let id = `${prefix}${suffix}`; let existing = doc.getElementById(id);
    while (existing && (existing as Element) !== pattern && !slots.patternContainer?.container.contains(existing)) { prefix = `workflow-background-${++backgroundSequence}`; id = `${prefix}${suffix}`; existing = doc.getElementById(id); }
    pattern.id = id;
  };
  updateId(); pattern.setAttribute('patternUnits', 'userSpaceOnUse');
  defs.append(pattern); svg.append(defs);
  let rect: SVGRectElement | undefined;
  let viewport = { x: 0, y: 0, zoom: 1 };
  const spacingAxes = (): [number, number] => { const axes = typeof config.spacing === 'number' ? [config.spacing, config.spacing] : config.spacing; return [axes[0] === 0 ? 1 / viewport.zoom : axes[0]!, axes[1] === 0 ? 1 / viewport.zoom : axes[1]!]; };
  const updateTransform = () => {
    const [gapX, gapY] = spacingAxes();
    const x = config.anchor === 'vue-flow' ? -config.offset.x - (config.pattern === 'cross' ? config.size : gapX) / 2 : config.offset.x;
    const y = config.anchor === 'vue-flow' ? -config.offset.y - (config.pattern === 'cross' ? config.size : gapY) / 2 : config.offset.y;
    pattern.setAttribute('patternTransform', `translate(${viewport.x} ${viewport.y}) scale(${viewport.zoom}) translate(${x} ${y})`);
    if (config.anchor === 'vue-flow' && !slots.pattern) pattern.querySelector('path')?.setAttribute('stroke-width', String(config.lineWidth / viewport.zoom));
  };
  const draw = () => {
    const [gapX, gapY] = spacingAxes();
    svg.dataset.workflowBackground = config.pattern; svg.style.backgroundColor = config.bgColor; updateId();
    pattern.setAttribute('width', String(gapX)); pattern.setAttribute('height', String(gapY)); pattern.setAttribute('opacity', String(config.opacity));
    if (!slots.pattern) pattern.replaceChildren();
    if (!slots.pattern && config.pattern === 'dots') {
      const dot = doc.createElementNS(ns, 'circle'); dot.setAttribute('cx', String(config.anchor === 'vue-flow' ? config.size / 2 : gapX / 2)); dot.setAttribute('cy', String(config.anchor === 'vue-flow' ? config.size / 2 : gapY / 2)); dot.setAttribute('r', String(config.size / 2)); dot.setAttribute('fill', config.color); if (config.patternClassName) dot.setAttribute('class', config.patternClassName); pattern.append(dot);
    } else if (!slots.pattern && (config.pattern === 'lines' || config.pattern === 'cross')) {
      const path = doc.createElementNS(ns, 'path'); const half = config.size / 2;
      const centerX = gapX / 2; const centerY = gapY / 2;
      const width = config.pattern === 'cross' ? config.size : gapX; const height = config.pattern === 'cross' ? config.size : gapY;
      path.setAttribute('d', config.anchor === 'vue-flow' ? `M ${width / 2} 0 V ${height} M 0 ${height / 2} H ${width}` : config.pattern === 'lines' ? `M ${gapX} 0 H 0 V ${gapY}` : `M ${centerX - half} ${centerY} H ${centerX + half} M ${centerX} ${centerY - half} V ${centerY + half}`);
      path.setAttribute('fill', 'none'); path.setAttribute('stroke', config.color); path.setAttribute('stroke-width', config.pattern === 'lines' ? String(config.size) : '1'); if (config.patternClassName) path.setAttribute('class', config.patternClassName); pattern.append(path);
    }
    if (config.pattern === 'none') { rect?.remove(); rect = undefined; }
    else if (!rect) { rect = doc.createElementNS(ns, 'rect'); rect.setAttribute('width', '100%'); rect.setAttribute('height', '100%'); svg.append(rect); }
    if (rect) { rect.setAttribute('fill', `url(#${pattern.id})`); rect.setAttribute('x', String(config.x)); rect.setAttribute('y', String(config.y)); }
    if (slots.overlay) svg.append(slots.overlay.container);
    updateTransform();
  };
  const context = (): WorkflowBackgroundRendererContext => ({ patternId: pattern.id, viewport: { ...viewport }, background: { ...config, spacing: typeof config.spacing === 'number' ? config.spacing : [...config.spacing], offset: { ...config.offset } } });
  const disposeSlots = (values: typeof slots) => {
    const failures: unknown[] = [];
    for (const slot of Object.values(values)) { try { slot.handle.dispose(); } catch (error) { failures.push(error); } }
    if (failures.length === 1) throw failures[0];
    if (failures.length) throw new AggregateError(failures, 'Background renderer disposal failed.');
  };
  const notifySlots = () => {
    const expected = revision;
    for (const slot of Object.values(slots)) { if (disposed || revision !== expected) return; slot.handle.update(context()); }
  };
  const setRenderers = (renderers: WorkflowBackgroundRenderers) => {
    if (disposed) throw new Error('Canvas background is disposed.');
    if (!renderers || typeof renderers !== 'object' || Array.isArray(renderers)) throw new TypeError('Invalid background renderers.');
    for (const key of ['patternContainer', 'pattern', 'overlay'] as const) if (renderers[key] !== undefined && typeof renderers[key] !== 'function') throw new TypeError('Invalid background renderer.');
    const expected = ++revision; const next: typeof slots = {}; let cleaned = false;
    try {
      for (const key of ['patternContainer', 'pattern', 'overlay'] as const) {
        if (key === 'pattern' && renderers.patternContainer) continue;
        const factory = renderers[key]; if (!factory) continue;
        const container = doc.createElementNS(ns, 'g'); const handle = factory(container, context());
        if (!handle || typeof handle.update !== 'function' || typeof handle.dispose !== 'function') {
          const invalid = new TypeError('Background renderer must provide update and dispose.');
          if (handle && typeof handle.dispose === 'function') { try { handle.dispose(); } catch (error) { throw new AggregateError([invalid, error], 'Invalid background renderer cleanup failed.'); } }
          throw invalid;
        }
        next[key] = { container, handle };
        if (disposed || revision !== expected) { cleaned = true; disposeSlots(next); if (disposed) throw new Error('Canvas background was disposed during renderer mount.'); return; }
      }
    } catch (error) {
      if (!cleaned) try { disposeSlots(next); } catch (cleanup) { throw new AggregateError([error, cleanup], 'Background renderer mount and cleanup failed.'); }
      throw error;
    }
    const previous = slots; slots = next;
    defs.replaceChildren(next.patternContainer?.container ?? pattern);
    if (next.pattern) pattern.replaceChildren(next.pattern.container);
    previous.overlay?.container.remove();
    draw();
    disposeSlots(previous);
  };
  draw();
  try { setRenderers(initialRenderers); } catch (error) { svg.remove(); throw error; }
  return {
    element: svg,
    update(next) {
      if (disposed) throw new Error('Canvas background is disposed.');
      if (!Number.isFinite(next.x) || !Number.isFinite(next.y) || !Number.isFinite(next.zoom) || next.zoom <= 0) throw new TypeError('Invalid background viewport.');
      revision++; viewport = { ...next };
      if (config.anchor === 'vue-flow' && (config.spacing === 0 || (typeof config.spacing !== 'number' && config.spacing.includes(0)))) draw(); else updateTransform();
      notifySlots(); if (disposed) throw new Error('Canvas background was disposed during renderer update.');
    },
    setOptions(next) {
      if (disposed) throw new Error('Canvas background is disposed.');
      const candidate = resolveWorkflowCanvasComposition({ background: next }).background;
      const previous = config; revision++; config = candidate;
      try { draw(); notifySlots(); if (disposed) throw new Error('Canvas background was disposed during renderer update.'); }
      catch (error) {
        if (disposed || config !== candidate) throw error;
        config = previous;
        try { draw(); notifySlots(); if (disposed) throw new Error('Canvas background was disposed during renderer update.'); } catch (rollback) { throw new AggregateError([error, rollback], 'Background renderer update and rollback failed.'); }
        throw error;
      }
    },
    setRenderers,
    destroy() { if (disposed) return; disposed = true; revision++; const previous = slots; slots = {}; svg.remove(); disposeSlots(previous); },
  };
}
