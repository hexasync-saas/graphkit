import { equivalentSelection } from './graph-state.js';
import { copyValue, isPlainData } from './graph-value.js';
import type { WorkflowCanvasNode, WorkflowCanvasRendererContext } from './canvas.js';
import type { WorkflowRendererFactory } from './renderer-registry.js';
import { createWorkflowNodeCardBatch, readWorkflowNodeCardHeight, workflowNodeCardBatches } from './node-card-batch.js';
import { shapeBlockPadding, shapePadding as outlinePadding, stadiumBlockPadding } from './routing/shapes.js';
import { acquireWorkflowNodeCardWrapStyle } from './node-card-wrap-style.js';
import { createWorkflowDefaultIcon } from './default-icons.js';

export interface WorkflowNodeCardLook {
  title?: string;
  /** Overrides the card title in the group's expand/collapse accessible name. */
  groupName?: string;
  subtitle?: string;
  caption?: string;
  kindLabel?: string;
  /** Content-flexible ordinary card; stadium uses its intrinsic recipe independently. */
  sizing?: 'content';
  /**
   * A short text or glyph supplied by the host; decorative beside the accessible title. Without one the default look
   * draws its built-in icon in the tile; `''` draws no tile.
   */
  icon?: string;
  /** Semantic icon badge tone; unknown or unsafe names use neutral design roles. */
  tone?: string;
  /** `fallback` is drawn when the image cannot load; the `alt` text by default. */
  logos?: readonly { src: string; alt: string; role?: 'source' | 'destination'; fallback?: string }[];
  indicators?: readonly { label: string; icon?: string }[];
  execution?: { state: 'ranOk' | 'ranFailed' | 'neverReached' | 'branchNotTaken' | 'indeterminate' | 'reached' | 'unfinished'; label: string; icon?: string };
  ariaLabel?: string;
  /** Optional host-provided accessibility identifier; independent of the graph node ID. */
  a11yNodeId?: string;
}
export interface WorkflowNodeCardIconContext {
  readonly role: 'main' | 'execution' | 'indicator';
  readonly node: Readonly<WorkflowCanvasNode>;
  readonly compact: boolean;
  readonly glyph?: string;
  readonly indicatorIndex?: number;
}
export type WorkflowNodeCardIconFactory = (container: HTMLElement, context: WorkflowNodeCardIconContext) => { update(context: WorkflowNodeCardIconContext): void; dispose(): void } | null;

export interface WorkflowNodeCardRenderer {
  readonly factory: WorkflowRendererFactory<WorkflowCanvasRendererContext>;
  setZoom(zoom: number): void;
  /** Set while capturing an export; restore afterwards, including on errors. */
  setExporting(exporting: boolean): void;
  /** Re-read host-provided look after locale or presentation changes. */
  refresh(): void;
}

const builtinTones: Readonly<Record<string, { background: string; color: string }>> = {
  blue: { background: 'var(--bh-color-blue-3)', color: 'var(--bh-color-blue-11)' },
  red: { background: 'var(--bh-color-red-3)', color: 'var(--bh-color-red-11)' },
  green: { background: 'var(--bh-color-green-3)', color: 'var(--bh-color-green-11)' },
  yellow: { background: 'var(--bh-color-yellow-3)', color: 'var(--bh-color-yellow-11)' },
  success: { background: 'var(--bh-color-background-success-subtle)', color: 'var(--bh-color-icon-success)' },
  warning: { background: 'var(--bh-color-background-warning-subtle)', color: 'var(--bh-color-icon-warning)' },
  danger: { background: 'var(--bh-color-background-danger-subtle)', color: 'var(--bh-color-icon-danger)' },
  info: { background: 'var(--bh-color-background-info-subtle)', color: 'var(--bh-color-icon-info)' },
};

/** Resolve a safe card tone without assigning it an application status. */
export function resolveWorkflowNodeCardTone(tone: string | undefined, tones?: Readonly<Record<string, { background: string; color: string }>>): { background: string; color: string } | undefined {
  if (typeof tone !== 'string' || !tone || !/^[A-Za-z0-9_-]+$/.test(tone)) return undefined;
  return (Object.hasOwn(tones ?? {}, tone) ? tones?.[tone] : undefined) ?? (Object.hasOwn(builtinTones, tone) ? builtinTones[tone] : undefined);
}

/**
 * Card content only: the canvas owns its shape, selection/focus rings, geometry and group controls.
 * Register `factory` for each host node type using the existing renderer registry. Keep setZoom
 * synchronized with the canvas viewport; setExporting forces full detail during scene capture.
 * The overview hides rich rows without removing them from layout, so zoom does not resize a node.
 */
export function createWorkflowNodeCardRenderer(options: {
  look(node: Readonly<WorkflowCanvasNode>): WorkflowNodeCardLook;
  overviewBelow?: number;
  /** Optional decorative icon renderer. Return null to retain the supplied glyph. */
  renderIcon?: WorkflowNodeCardIconFactory;
  /** Host-defined semantic tone roles; built-in roles remain available. */
  tones?: Readonly<Record<string, { background: string; color: string }>>;
}): WorkflowNodeCardRenderer & { refreshShapePadding(ids?: readonly string[]): void } {
  const threshold = options.overviewBelow ?? 0.6;
  if (!Number.isFinite(threshold) || threshold < 0 || (options.renderIcon !== undefined && typeof options.renderIcon !== 'function')) throw new TypeError('Invalid node card options.');
  let zoom = 1; let exporting = false; const batch = createWorkflowNodeCardBatch();
  type Card = { render(): void; detail(): void; refreshShapePadding(): void };
  const cards = new Set<Card>();
  const cardsById = new Map<string, Set<Card>>();
  let observer: ResizeObserver | undefined; const observedRows = new Map<Element, () => void>();
  const addCard = (id: string, card: Card) => {
    const bucket = cardsById.get(id) ?? new Set(); bucket.add(card); cardsById.set(id, bucket);
  };
  const removeCard = (id: string, card: Card) => {
    const bucket = cardsById.get(id); if (!bucket) return; bucket.delete(card); if (!bucket.size) cardsById.delete(id);
  };
  const factory: WorkflowRendererFactory<WorkflowCanvasRendererContext> = (container, initial) => {
    const doc = container.ownerDocument;
    const root = doc.createElement('div'); root.dataset.workflowNodeCard = ''; root.setAttribute('role', 'group');
    Object.assign(root.style, { position: 'relative', minWidth: '0', width: '100%', boxSizing: 'border-box', color: 'var(--graphkit-node-title, var(--bh-diagram-node-title))' });
    // The default tile background tints --graphkit-accent only when the host sets it. With the accent unset this property
    // is invalid at computed-value time, so the tile's var() falls back to the design token exactly as before.
    root.style.setProperty('--graphkit-internal-accent-tile', 'color-mix(in srgb, var(--graphkit-accent) 15%, transparent)');
    const rows = doc.createElement('div'); rows.dataset.cardRows = '';
    const overview = doc.createElement('div'); overview.dataset.cardOverview = ''; overview.setAttribute('aria-hidden', 'true');
    Object.assign(overview.style, { position: 'absolute', inset: '0', display: 'flex', alignItems: 'center', boxSizing: 'border-box', gap: 'var(--bh-space-100)' });
    root.append(rows, overview); container.append(root); const releaseWrapStyle = acquireWorkflowNodeCardWrapStyle(container);
    let context = initial; let disposed = false; let rendering = false;
    /** Everything the content on display was drawn from, or undefined when it must be drawn again. */
    let drawnFrom: unknown[] | undefined;
    type Icon = { container: HTMLElement; instance: NonNullable<ReturnType<WorkflowNodeCardIconFactory>> };
    let icons = new Map<string, Icon>();
    type Logo = { key?: string; image: HTMLImageElement; fallback: HTMLElement; load: () => void; error: () => void };
    let logos: Logo[] = [];
    const disposeLogos = (items: Iterable<Logo>) => {
      const errors: unknown[] = [];
      for (const item of items) for (const [type, listener] of [['load', item.load], ['error', item.error]] as const) try { item.image.removeEventListener(type, listener); } catch (error) { errors.push(error); }
      if (errors.length === 1) throw errors[0];
      if (errors.length > 1) throw new AggregateError(errors, 'Node card logo cleanup failed.');
    };
    const disposeIcons = (items: Iterable<Icon>) => {
      const errors: unknown[] = [];
      for (const item of items) try { item.instance.dispose(); } catch (error) { errors.push(error); }
      if (errors.length === 1) throw errors[0];
      if (errors.length) throw new AggregateError(errors, 'Node card icon cleanup failed.');
    };
    const disposeParts = (logoItems: Iterable<Logo>, iconItems: Iterable<Icon>) => {
      const errors: unknown[] = [];
      try { disposeLogos(logoItems); } catch (error) { errors.push(error); }
      try { disposeIcons(iconItems); } catch (error) { errors.push(error); }
      if (errors.length === 1) throw errors[0];
      if (errors.length > 1) throw new AggregateError(errors, 'Node card cleanup failed.');
    };
    /** Whole pixels by which the glyph boxes reach above or below the rows: a font can be taller than its line height. */
    const textOverhang = () => {
      const box = rows.getBoundingClientRect(); const scale = box.height / rows.offsetHeight; const range = doc.createRange(); range.selectNodeContents(rows);
      // A rotated card gives no usable line boxes; one pixel covers the design tokens' fonts.
      if (!(scale > 0) || typeof range.getClientRects !== 'function' || Math.abs(box.width / rows.offsetWidth / scale - 1) > .02) return 1;
      let most = 0; for (const rect of range.getClientRects()) if (rect.width > 0 && rect.height > 0) most = Math.max(most, box.top - rect.top, rect.bottom - box.bottom);
      return Math.max(0, Math.ceil(most / scale - .1));
    };
    /** An automatic height grows so the full wrapped title stays inside a stadium's round ends; a host height keeps its content as is. */
    function* stadiumPadding(node: WorkflowCanvasNode, nodeElement: HTMLElement): Generator<void, [number, number]> {
      if (node.height !== undefined) return [0, 0];
      const style = doc.defaultView!.getComputedStyle(nodeElement); const pixels = (value: string) => Number.parseFloat(value) || 0;
      if (nodeElement.style.height && nodeElement.style.height !== 'auto' || style.maxHeight && style.maxHeight !== 'none') return [0, 0];
      // Typed OM preserves `auto`, unlike getComputedStyle's used pixel height.
      if (typeof nodeElement.computedStyleMap === 'function') try { if (nodeElement.computedStyleMap().get('height')?.toString() !== 'auto') return [0, 0]; } catch { /* The measured height below still finds a fixed one. */ }
      const cardStyle = doc.defaultView!.getComputedStyle(root);
      const top = pixels(style.paddingTop) + pixels(style.borderTopWidth); const bottom = pixels(style.paddingBottom) + pixels(style.borderBottomWidth);
      const side = Math.min(pixels(style.paddingLeft) + pixels(style.borderLeftWidth) + pixels(cardStyle.paddingLeft), pixels(style.paddingRight) + pixels(style.borderRightWidth) + pixels(cardStyle.paddingRight));
      const floor = pixels(style.minHeight) + (style.boxSizing === 'border-box' ? 0 : top + bottom);
      const height = rows.offsetHeight; if (!height) return [0, 0];
      // One more pixel absorbs the rounding of layout offsets and keeps the text corners clear of the outline.
      const clearance = textOverhang() + 1;
      const padding = stadiumBlockPadding(nodeElement.offsetWidth, height + 2 * clearance, side, top - clearance, bottom - clearance, floor);
      if (!padding[0] && !padding[1]) return padding;
      yield;
      root.style.paddingTop = '0px'; root.style.paddingBottom = '0px';
      yield;
      return Math.abs(nodeElement.offsetHeight - Math.max(height + top + bottom, floor)) <= 1.5 ? padding : [0, 0];
    }
    const updateShapePadding = () => { if (!disposed) batch.fit(untilDisposed(shapePadding())); };
    function* untilDisposed(steps: Iterator<void>): Generator<void> { while (!disposed && !steps.next().done) yield; }
    /** Yields at each change between writing and reading. */
    function* shapePadding(): Generator<void> {
      const { geometry } = context;
      const node = context.state as WorkflowCanvasNode;
      const shape = node.shape;
      const nodeElement = container.parentElement;
      let intrinsic = false;
      if ((shape === 'diamond' || shape === 'ellipse') && nodeElement?.hasAttribute('data-node-id')) {
        if (typeof nodeElement.computedStyleMap === 'function') {
          try { intrinsic = nodeElement.computedStyleMap().get('width')?.toString() === 'max-content'; } catch { /* Retain the normal sizing path. */ }
        } else {
          // Without Typed OM only the inline declaration (host `node.style`) is
          // observable; getComputedStyle reports the used pixel width instead.
          intrinsic = nodeElement.style.width === 'max-content';
        }
      }
      if (intrinsic && nodeElement) {
        // Grid tracks express the outline inset as a fraction of the final width.
        // This avoids the feedback loop caused by measuring an intrinsic width and
        // then changing the padding which contributed to that width.
        const fraction = shape === 'diamond' ? .25 : (1 - Math.SQRT1_2) / 2;
        const sideTrack = fraction / (1 - 2 * fraction);
        const style = doc.defaultView!.getComputedStyle(nodeElement);
        const pixels = (value: string) => Number.parseFloat(value) || 0;
        const left = pixels(style.paddingLeft) + pixels(style.borderLeftWidth);
        const right = pixels(style.paddingRight) + pixels(style.borderRightWidth);
        const leftNeed = 4 + fraction * (left + right) - left;
        const rightNeed = 4 + fraction * (left + right) - right;
        const total = (leftNeed + rightNeed) / (1 - 2 * fraction);
        let leftBase = leftNeed + fraction * total; let rightBase = rightNeed + fraction * total;
        if (leftBase < 0) { leftBase = 0; rightBase = Math.max(0, rightNeed / (1 - fraction)); }
        else if (rightBase < 0) { rightBase = 0; leftBase = Math.max(0, leftNeed / (1 - fraction)); }
        yield;
        const tracks = `minmax(0, ${sideTrack}fr) minmax(0, 1fr) minmax(0, ${sideTrack}fr)`;
        Object.assign(root.style, { display: 'grid', gridTemplateColumns: tracks, paddingLeft: `${leftBase}px`, paddingRight: `${rightBase}px` });
        Object.assign(rows.style, { gridColumn: '2', minWidth: '0' });
        Object.assign(overview.style, { display: 'grid', gridTemplateColumns: tracks, columnGap: '0', paddingLeft: `${leftBase}px`, paddingRight: `${rightBase}px` });
        yield;
        const vertical = shapeBlockPadding(shape, rows.offsetHeight);
        yield;
        root.style.paddingTop = `${vertical}px`; root.style.paddingBottom = `${vertical}px`;
        return;
      }
      yield;
      root.style.display = ''; root.style.gridTemplateColumns = '';
      rows.style.gridColumn = ''; rows.style.minWidth = '';
      overview.style.display = 'flex'; overview.style.gridTemplateColumns = ''; overview.style.gap = 'var(--bh-space-100)';
      const [left, right] = shape && shape !== 'rect' ? outlinePadding(shape, geometry.width, geometry.height) : [0, 0];
      root.style.paddingLeft = `${left}px`; root.style.paddingRight = `${right}px`;
      overview.style.paddingLeft = `${left}px`; overview.style.paddingRight = `${right}px`;
      if (shape === 'stadium' && nodeElement?.hasAttribute('data-node-id')) {
        yield;
        const [top, bottom] = yield* stadiumPadding(node, nodeElement);
        yield;
        root.style.paddingTop = `${top}px`; root.style.paddingBottom = `${bottom}px`;
        // The overview lies over the same area as the rows, also when the host's own insets differ.
        overview.style.paddingTop = `${top}px`; overview.style.paddingBottom = `${bottom}px`;
        return;
      }
      overview.style.paddingTop = ''; overview.style.paddingBottom = '';
      // Only these outlines depend on the row height; reading it for the others would force a browser layout per card.
      let vertical = 0;
      if (shape === 'diamond' || shape === 'ellipse') { yield; vertical = shapeBlockPadding(shape, rows.offsetHeight); yield; }
      root.style.paddingTop = `${vertical}px`; root.style.paddingBottom = `${vertical}px`;
    }
    const text = (parent: HTMLElement, name: string, value?: string) => {
      if (!value) return;
      const element = doc.createElement('span'); element.dataset.cardField = name; element.textContent = value; element.title = value;
      if (name === 'title') element.style.font = 'var(--bh-font-heading-xsmall)';
      else if (name === 'subtitle') element.style.font = 'var(--bh-font-body-default)';
      else if (name === 'kind' || name === 'caption' || name === 'execution') element.style.font = 'var(--bh-font-body-small)';
      if (name === 'icon' || name === 'execution-icon') element.setAttribute('aria-hidden', 'true');
      if (name === 'title' || name === 'kind') {
        const shape = (context.state as WorkflowCanvasNode).shape;
        // D11: wrap defaults live in the canvas stylesheet as zero-specificity :where() rules on data-card-wrap, so plain
        // consumer CSS (or --graphkit-card-text-white-space / --graphkit-card-text-wrap) can choose clip, ellipsis or no-break.
        element.dataset.cardWrap = shape === 'diamond' || shape === 'ellipse' ? 'break-word' : 'anywhere';
      }
      if (name === 'kind') element.style.color = 'var(--graphkit-node-description, var(--graphkit-contrast-muted, var(--bh-diagram-node-title)))';
      if (name === 'subtitle' || name === 'caption' || name === 'execution') element.dataset.cardWrap = 'anywhere';
      parent.append(element); return element;
    };
    const detail = () => {
      const compact = !exporting && zoom < threshold;
      root.dataset.detail = compact ? 'overview' : 'full';
      rows.style.visibility = compact ? 'hidden' : '';
      overview.style.visibility = compact ? '' : 'hidden';
    };
    const render = () => {
      if (disposed) return;
      if (rendering) throw new Error('Reentrant node card render.');
      rendering = true;
      const nextIcons = new Map<string, Icon>(); const created: Icon[] = [];
      const placements: { parent: HTMLElement; placeholder: HTMLElement; icon: Icon }[] = [];
      const nextLogos: Logo[] = []; const createdLogos: Logo[] = [];
      const logoPlacements: { image: HTMLElement; fallback: HTMLElement; logo: Logo }[] = [];
      const availableLogos = new Map<string, { entries: Logo[]; index: number }>();
      for (const logo of logos) if (logo.key !== undefined) { const bucket = availableLogos.get(logo.key) ?? { entries: [], index: 0 }; bucket.entries.push(logo); availableLogos.set(logo.key, bucket); }
      try {
      const node = context.state as WorkflowCanvasNode; const look = options.look(node);
      if (!look || typeof look !== 'object') throw new TypeError('Node card look must be an object.');
      if (look.a11yNodeId != null && typeof look.a11yNodeId !== 'string') throw new TypeError('Node card accessibility ID must be a string.');
      if (look.a11yNodeId == null) root.removeAttribute('data-bh-node-id'); else root.setAttribute('data-bh-node-id', look.a11yNodeId);
      const tone = typeof look.tone === 'string' && /^[A-Za-z0-9_-]+$/.test(look.tone) ? look.tone : undefined;
      if (tone) root.dataset.cardTone = tone; else delete root.dataset.cardTone;
      // Without a tone the default look paints the tile in the brand's info tone, as beehexa.design's step tiles; a tone
      // that neither the host nor the design tokens define stays neutral.
      const badgeTone = resolveWorkflowNodeCardTone(tone, options.tones) ?? (tone ? { background: 'var(--bh-color-background-neutral-subtle)', color: 'var(--bh-color-icon)' } : { background: 'var(--graphkit-card-tile-bg, var(--graphkit-internal-accent-tile, var(--bh-color-background-info-subtle)))', color: 'var(--graphkit-card-tile-fg, var(--graphkit-accent, var(--bh-color-icon-info)))' });
      const explicitTone = !!tone && Object.hasOwn(options.tones ?? {}, tone);
      const badgeBackground = tone && !explicitTone ? `var(--graphkit-tone-${tone}-bg, ${badgeTone.background})` : badgeTone.background;
      const badgeColor = explicitTone ? badgeTone.color : tone ? `var(--graphkit-tone-${tone}-fg, var(--graphkit-contrast-tone, ${badgeTone.color}))` : `var(--graphkit-contrast-tone, ${badgeTone.color})`;
      const icon = (parent: HTMLElement, role: WorkflowNodeCardIconContext['role'], compact: boolean, glyph?: string, indicatorIndex?: number) => {
        const key = `${role}:${compact}:${indicatorIndex ?? ''}`;
        const iconContext: WorkflowNodeCardIconContext = { role, node, compact, ...(glyph === undefined ? {} : {glyph}), ...(indicatorIndex === undefined ? {} : {indicatorIndex}) };
        let item = icons.get(key);
        if (options.renderIcon) {
          if (item) item.instance.update(iconContext);
          else {
            const container = doc.createElement('span'); container.dataset.cardIcon = role; container.setAttribute('aria-hidden', 'true');
            const instance = options.renderIcon(container, iconContext);
            if (instance !== null) {
              if (!instance || typeof instance.update !== 'function' || typeof instance.dispose !== 'function') {
                const error = new TypeError('Node card icon renderer must provide update and dispose.');
                if (instance && typeof instance.dispose === 'function') try { instance.dispose(); } catch (cleanup) { throw new AggregateError([error, cleanup], 'Invalid node card icon renderer and cleanup failed.'); }
                throw error;
              }
              item = {container, instance}; created.push(item);
            }
          }
        }
        if (disposed) throw new Error('Node card was disposed during icon rendering.');
        if (!item && role === 'main' && glyph === undefined) {
          // The default look's icon for a card without one; `icon: ''` draws no tile.
          const element = doc.createElement('span'); element.dataset.cardField = 'icon'; element.dataset.cardDefaultIcon = ''; element.setAttribute('aria-hidden', 'true');
          Object.assign(element.style, { display: 'inline-grid', placeItems: 'center' });
          element.append(createWorkflowDefaultIcon(doc, 'node', compact ? 'var(--bh-size-icon-default)' : 'var(--graphkit-card-icon-size, var(--bh-size-icon-medium))'));
          parent.append(element); return element;
        }
        if (!item) return text(parent, role === 'main' ? 'icon' : 'execution-icon', glyph);
        nextIcons.set(key, item); const placeholder = doc.createElement('span'); parent.append(placeholder); placements.push({parent, placeholder, icon:item});
        return item.container;
      };
      const badge = (parent: HTMLElement, compact: boolean) => { const element = icon(parent, 'main', compact, look.icon); if (element) { Object.assign(element.style, { background: badgeBackground, color: badgeColor, borderRadius: 'var(--bh-radius-050)' }); return true; } return false; };
      const execution = (parent: HTMLElement, compact: boolean): HTMLElement | undefined => {
        if (!look.execution) return undefined;
        const wrapper = doc.createElement('span');
        const marker = icon(wrapper, 'execution', compact, look.execution.icon);
        if (!marker) return text(parent, 'execution', look.execution.label);
        wrapper.setAttribute('role', 'img'); wrapper.setAttribute('aria-label', look.execution.label); wrapper.title = look.execution.label;
        wrapper.style.color = 'var(--graphkit-node-execution-ink, var(--graphkit-node-title, var(--bh-diagram-node-title)))';
        parent.append(wrapper);
        return undefined;
      };
      const name = look.title || node.label || node.id;
      const label = [look.ariaLabel || name, look.kindLabel, look.subtitle, look.caption, ...(look.logos ?? []).map(item => item.alt), ...(look.indicators ?? []).map(item => item.label), look.execution?.label].filter(Boolean).join('. ');
      root.setAttribute('aria-label', label);
      if (look.execution) root.dataset.executionState = look.execution.state; else delete root.dataset.executionState;
      const stadium = node.shape === 'stadium';
      const nodeElement = container.parentElement;
      const cardHeight = (!node.shape || node.shape === 'rect') && nodeElement ? batch.takeHeight(nodeElement) ?? readWorkflowNodeCardHeight(nodeElement, node) : undefined;
      // A host's icon renderer is told about every update, so its cards are always drawn again. The same holds for a look
      // with an object that is kept by reference, because its host may change it. A logo without a key is loaded again.
      const drawing = options.renderIcon || !isPlainData(look) ? undefined : [copyValue(look, new WeakMap()), node.id, node.label, node.shape, node.height === undefined, context.geometry.height, cardHeight, badgeBackground, badgeColor, doc.baseURI];
      if (drawing && drawnFrom && logos.every(logo => logo.key !== undefined) && equivalentSelection(drawing, drawnFrom)) { updateShapePadding(); detail(); return; }
      drawnFrom = undefined;
      const header = doc.createElement('div'); Object.assign(header.style, { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 'var(--bh-space-100)', minWidth: '0' });
      const heightPolicy = cardHeight?.policy ?? (node.height === undefined ? 'auto' : 'bounded');
      // Without an authoritative sizing mode retain the previous card layout.
      const columns = (!node.shape || node.shape === 'rect') && heightPolicy !== 'unknown';
      const usedHeight = columns && cardHeight?.used !== undefined ? cardHeight.used : context.geometry.height;
      const tileMaxHeight = Number.isFinite(usedHeight) ? Math.min(context.geometry.height, usedHeight) : context.geometry.height;
      const body = doc.createElement('div'); const stack = doc.createElement('div');
      if (columns) {
        Object.assign(body.style, { display: 'flex', alignItems: 'flex-start', gap: 'var(--bh-space-100)', minWidth: '0' });
        Object.assign(stack.style, { display: 'flex', flex: '1 1 0', flexDirection: 'column', minWidth: 'min-content', gap: 'var(--bh-space-050)' });
        const tile = doc.createElement('span');
        Object.assign(tile.style, { display: 'inline-grid', placeItems: 'center', flex: '0 1 var(--bh-diagram-tile-size)', minWidth: 'min-content', width: 'var(--bh-diagram-tile-size)', aspectRatio: '1', ...(heightPolicy === 'bounded' ? { maxWidth: `${tileMaxHeight}px` } : {}) });
        if (badge(tile, false)) {
          tile.style.background = badgeBackground;
          tile.style.color = badgeColor;
          tile.style.borderRadius = 'var(--bh-radius-050)'; body.append(tile);
        }
        header.style.flexWrap = 'nowrap';
      } else badge(header, false);
      const executionLabel = execution(header, false);
      const cardTitle = text(header, 'title', name);
      if (columns && executionLabel) header.style.flexWrap = 'wrap';
      else if (columns && cardTitle) cardTitle.style.flex = '1 1 0';
      if (!stadium && !columns) text(header, 'kind', look.kindLabel);
      if (columns) { stack.append(header); text(stack, 'kind', look.kindLabel); body.append(stack); }
      const rich = doc.createElement('div'); rich.dataset.cardRich = '';
      Object.assign(rich.style, { display: 'grid', gap: 'var(--bh-space-100)', color: 'var(--graphkit-node-description, var(--graphkit-contrast-muted, var(--bh-diagram-node-title)))' });
      if (!stadium) { text(rich, 'subtitle', look.subtitle); text(rich, 'caption', look.caption); }
      // The logos share one row, as Vue Flow's `wf-node__logos`; the strip is drawn only when there is a logo.
      const strip = doc.createElement('div'); strip.dataset.cardLogos = '';
      Object.assign(strip.style, { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 'var(--bh-space-050)' });
      if (!stadium && look.logos?.length) rich.append(strip);
      for (const logo of stadium ? [] : look.logos ?? []) {
        const src = logo.src; let resolvedSrc: string | undefined;
        if (typeof src === 'string') try { resolvedSrc = new URL(src, doc.baseURI).href; } catch { /* Invalid URLs use the normal fresh-image path. */ }
        const alt = logo.alt; const title = logo.alt; const role = logo.role; const roleValue = role ? logo.role : undefined; const fallbackText = logo.fallback ?? logo.alt;
        const key = resolvedSrc !== undefined && [src, alt, title, fallbackText].every(value => typeof value === 'string') && (roleValue === undefined || typeof roleValue === 'string') ? JSON.stringify([src, resolvedSrc, alt, title, !!role, roleValue, fallbackText]) : undefined;
        const bucket = key === undefined ? undefined : availableLogos.get(key); let item = bucket?.entries[bucket.index++];
        if (item) {
          const image = doc.createElement('span'); const fallback = doc.createElement('span'); strip.append(image, fallback); logoPlacements.push({ image, fallback, logo: item });
        } else {
          const image = doc.createElement('img'); image.style.maxWidth = '100%'; image.src = src; image.alt = alt; image.title = title; if (role) image.dataset.logoRole = roleValue!;
          const fallback = doc.createElement('span'); fallback.textContent = fallbackText; fallback.hidden = true; fallback.dataset.logoFallback = ''; fallback.style.font = 'var(--bh-font-body-small)';
          Object.assign(fallback.style, { whiteSpace: 'normal', overflowWrap: 'anywhere' });
          const load = () => { image.hidden = false; fallback.hidden = true; }; const error = () => { image.hidden = true; fallback.hidden = false; };
          image.addEventListener('load', load); image.addEventListener('error', error); if (role) fallback.dataset.logoRole = roleValue!; item = { key, image, fallback, load, error }; createdLogos.push(item); strip.append(image, fallback);
        }
        nextLogos.push(item);
      }
      for (const [index, indicator] of (stadium ? [] : look.indicators ?? []).entries()) {
        const item = doc.createElement('span'); item.dataset.cardField = 'indicator'; item.title = indicator.label; item.style.font = 'var(--bh-font-body-small)';
        Object.assign(item.style, { whiteSpace: 'normal', overflowWrap: 'anywhere' });
        const element = icon(item, 'indicator', false, indicator.icon, index); if (element && indicator.label) item.append(doc.createTextNode(' ')); item.append(doc.createTextNode(indicator.label)); rich.append(item);
      }
      const compact = doc.createElement('div'); Object.assign(compact.style, { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 'var(--bh-space-100)', minWidth: '0' });
      compact.style.gridColumn = '2';
      if (!stadium) badge(compact, true); execution(compact, true); text(compact, 'title', name);
      if (disposed) throw new Error('Node card was disposed during icon rendering.');
      for (const placement of placements) { placement.parent.replaceChild(placement.icon.container, placement.placeholder); if (disposed) throw new Error('Node card was disposed during icon rendering.'); }
      for (const placement of logoPlacements) {
        strip.replaceChild(placement.logo.image, placement.image); if (disposed) throw new Error('Node card was disposed during logo rendering.');
        strip.replaceChild(placement.logo.fallback, placement.fallback); if (disposed) throw new Error('Node card was disposed during logo rendering.');
      }
      if(columns) stack.append(rich);
      rows.replaceChildren(...(columns ? [body] : [header, rich])); if (disposed) throw new Error('Node card was disposed during rendering.');
      overview.replaceChildren(compact); if (disposed) throw new Error('Node card was disposed during rendering.');
      const removed = [...icons.entries()].filter(([key, item]) => nextIcons.get(key) !== item).map(([, item]) => item);
      const keptLogos = new Set(nextLogos); const removedLogos = logos.filter(logo => !keptLogos.has(logo));
      icons = nextIcons; created.length = 0; logos = nextLogos; createdLogos.length = 0; disposeParts(removedLogos, removed);
      if (disposed) throw new Error('Node card was disposed during cleanup.');
      updateShapePadding();
      detail();
      drawnFrom = drawing;
      } catch (error) {
        try { disposeParts(createdLogos, created); } catch (cleanup) { throw new AggregateError([error, cleanup], 'Node card render and icon cleanup failed.'); }
        throw error;
      } finally { rendering = false; }
    };
    const card = { render, detail, refreshShapePadding: () => { if (root.isConnected) updateShapePadding(); } };
    try { render(); cards.add(card); addCard(context.id, card); } catch (error) { root.remove(); throw error; }
    const Observer = doc.defaultView?.ResizeObserver;
    // One observer for all cards reports their rows together, so their outlines are fitted together.
    if (!observer && Observer) observer = new Observer(entries => batch.run(new Map(), () => { for (const entry of entries) observedRows.get(entry.target)?.(); }));
    observedRows.set(rows, updateShapePadding); observer?.observe(rows);
    return { update(next) { if (disposed) return; if (context.id !== next.id) { removeCard(context.id, card); addCard(next.id, card); } context = next; render(); }, dispose() { if (disposed) return; disposed = true; releaseWrapStyle(); observer?.unobserve(rows); observedRows.delete(rows); cards.delete(card); removeCard(context.id, card); const previous = icons; icons = new Map(); const previousLogos = logos; logos = []; try { disposeParts(previousLogos, previous.values()); } finally { root.remove(); } } };
  };
  const renderer: ReturnType<typeof createWorkflowNodeCardRenderer> = {
    factory,
    setZoom(value) { if (!Number.isFinite(value) || value <= 0) throw new TypeError('Invalid node detail zoom.'); zoom = value; for (const card of cards) card.detail(); },
    setExporting(value) { exporting = value; for (const card of cards) card.detail(); },
    refresh() { for (const card of cards) card.render(); },
    refreshShapePadding(ids) {
      batch.run(new Map(), () => {
        if (ids === undefined) { for (const card of cards) card.refreshShapePadding(); return; }
        for (const id of new Set(ids)) for (const card of cardsById.get(id) ?? []) card.refreshShapePadding();
      });
    },
  };
  workflowNodeCardBatches.set(renderer, batch);
  return renderer;
}
