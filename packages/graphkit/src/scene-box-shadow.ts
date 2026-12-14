import { isWorkflowNonExpandingFilter, WorkflowUnmeasurableAncestorInkError, workflowAncestorInkBounds } from './scene-ancestor-ink.js';

type Rect = { left: number; top: number; right: number; bottom: number };
const SHARP_DROP_SHADOW = /^drop-shadow\(rgba?\([^)]*\)\s+(-?(?:\d+(?:\.\d+)?|\.\d+))px\s+(-?(?:\d+(?:\.\d+)?|\.\d+))px(?:\s+0px)?\)$/;

type Effects = Readonly<{ boxShadow: string; outlineStyle: string; borderImageOutset: string; filter: string; backdropFilter: string }>;

function isTranslation(element: Element, value: string): boolean {
  if (!value || value === 'none') return true;
  const typed = element as unknown as { computedStyleMap?: () => { get(name: string): { toMatrix?: () => DOMMatrixReadOnly } | undefined } };
  try {
    const matrix = typed.computedStyleMap?.().get('transform')?.toMatrix?.();
    return !!matrix && matrix.is2D && [matrix.a, matrix.b, matrix.c, matrix.d, matrix.e, matrix.f].every(Number.isFinite) && matrix.a === 1 && matrix.b === 0 && matrix.c === 0 && matrix.d === 1;
  } catch { return false; }
}

export function isWorkflowBoxShadowTransformSafe(element: Element, style: CSSStyleDeclaration): boolean {
  return isWorkflowBoxShadowZoomSafe(element) && isTranslation(element, style.getPropertyValue('transform')) && !['translate', 'rotate', 'scale', 'perspective', 'offset-path'].some(name => { const value = style.getPropertyValue(name); return !!value && value !== 'none'; });
}

export function isWorkflowBoxShadowZoomSafe(element: Element): boolean {
  const view = element.ownerDocument.defaultView;
  const getter = view && Object.getOwnPropertyDescriptor(view.Element.prototype, 'currentCSSZoom')?.get;
  if (!getter) return false;
  try { return Reflect.apply(getter, element, []) === 1; } catch { return false; }
}

/** Whether an image's replaced content is contained by its border box. */
function imageContentContained(style: CSSStyleDeclaration): boolean {
  const clipMargin = style.getPropertyValue('overflow-clip-margin');
  if (['clip', 'hidden'].includes(style.overflowX) && ['clip', 'hidden'].includes(style.overflowY) && ['0px', 'content-box', 'padding-box', 'border-box'].includes(clipMargin)) return true;
  if (!['fill', 'contain', 'scale-down'].includes(style.objectFit)) return false;
  const position = style.objectPosition.trim().split(/\s+/);
  return position.length === 2 && position.every(value => /^(?:\d+(?:\.\d+)?|\.\d+)%$/.test(value) && Number(value.slice(0, -1)) <= 100);
}

/** Conservative shadow envelopes in the measured clone's screen coordinates. */
export function collectWorkflowBoxShadowBounds(root: HTMLElement, sourceTransformSafe: (element: Element) => boolean = () => true, kind: 'box-shadow' | 'outline' = 'box-shadow', filterSource?: (element: Element) => boolean): { bounds: Rect[]; outlines: Rect[]; filters: Rect[]; unresolved: { element: Element; effects: Effects }[] } {
  const view = root.ownerDocument.defaultView;
  if (!view) throw new Error('Cannot measure box shadows without a browsing context.');
  const bounds: Rect[] = []; const outlines: Rect[] = []; const filters: Rect[] = []; const unresolved: { element: Element; effects: Effects }[] = [];
  const intervals = new WeakMap<Element, { start: number; end: number }>(); let ordinal = 0;
  const visit: { element: Element; exit: boolean }[] = [{ element: root, exit: false }];
  while (visit.length) {
    const { element, exit } = visit.pop()!;
    if (exit) { intervals.get(element)!.end = ordinal; continue; }
    intervals.set(element, { start: ordinal++, end: ordinal }); visit.push({ element, exit: true });
    for (let index = element.children.length - 1; index >= 0; index--) visit.push({ element: element.children[index]!, exit: false });
  }
  const within = (outer: Element, inner: Element): boolean => {
    const a = intervals.get(outer); const b = intervals.get(inner);
    return !!a && !!b && a.start <= b.start && b.start < a.end;
  };
  const offsetParentGetter = Object.getOwnPropertyDescriptor(view.HTMLElement.prototype, 'offsetParent')?.get;
  const pending: { element: Element; safe: boolean; clip?: { element: Element; rect: Rect }; hidden: boolean }[] = [{ element: root, safe: true, hidden: false }];
  while (pending.length) {
    const { element, safe: parentSafe, clip: inheritedClip, hidden: parentHidden } = pending.pop()!;
    const style = view.getComputedStyle(element);
    const hidden = parentHidden || style.display === 'none' || style.opacity === '0' || style.getPropertyValue('content-visibility') === 'hidden';
    const transformed = !sourceTransformSafe(element) || !isWorkflowBoxShadowTransformSafe(element, style);
    const zoom = style.getPropertyValue('zoom'); const filter = style.getPropertyValue('filter'); const backdrop = style.getPropertyValue('backdrop-filter');
    const safe = parentSafe && !transformed && (!zoom || zoom === '1' || zoom === 'normal') && (!filter || filter === 'none' || isWorkflowNonExpandingFilter(filter)) && (!backdrop || backdrop === 'none');
    const offsetParent = style.position === 'absolute' && offsetParentGetter && element instanceof view.HTMLElement ? Reflect.apply(offsetParentGetter, element, []) as Element | null : null;
    const positionedOutsideClip = ['fixed', 'sticky'].includes(style.position) || (style.position === 'absolute' && (!inheritedClip || !offsetParent || !within(inheritedClip.element, offsetParent)));
    const clip = positionedOutsideClip ? undefined : inheritedClip;
    const shadow = style.getPropertyValue('box-shadow');
    const box = shadow && shadow !== 'none' && element.namespaceURI === 'http://www.w3.org/1999/xhtml' && !hidden && style.visibility !== 'hidden' && style.visibility !== 'collapse' && element.getClientRects().length > 0;
    if (box && kind === 'box-shadow') {
      const effects = Object.freeze({ boxShadow: shadow, outlineStyle: style.getPropertyValue('outline-style'), borderImageOutset: style.getPropertyValue('border-image-outset'), filter, backdropFilter: backdrop });
      const shadowStyle = root.ownerDocument.createElement('span').style; shadowStyle.setProperty('box-shadow', shadow);
      try {
        const ink = workflowAncestorInkBounds(element, shadowStyle);
        if (ink.length && !safe) throw new WorkflowUnmeasurableAncestorInkError('Cannot measure transformed box shadow in the workflow scene.');
        for (const rect of ink) bounds.push(rect);
      } catch (error) {
        if (!(error instanceof WorkflowUnmeasurableAncestorInkError)) throw error;
        if (safe && clip) bounds.push(clip.rect);
        else unresolved.push({ element, effects });
      }
    }
    const outline = style.getPropertyValue('outline-style');
    if (safe && outline && !['none', 'hidden', 'auto'].includes(outline) && element.namespaceURI === 'http://www.w3.org/1999/xhtml' && !hidden && style.visibility !== 'hidden' && style.visibility !== 'collapse' && element.getClientRects().length) {
      const outlineStyle = root.ownerDocument.createElement('span').style;
      for (const name of ['outline-style', 'outline-width', 'outline-offset']) outlineStyle.setProperty(name, style.getPropertyValue(name));
      try {
        for (const rect of workflowAncestorInkBounds(element, outlineStyle)) outlines.push(rect);
      } catch (error) {
        if (!(error instanceof WorkflowUnmeasurableAncestorInkError)) throw error;
      }
    }
    // A sharp shadow of an otherwise undecorated leaf is contained by its
    // translated border box. Other filter forms keep their existing behavior.
    const drop = filterSource && filter.startsWith('drop-shadow(') ? SHARP_DROP_SHADOW.exec(filter) : null;
    const content = style.getPropertyValue('content');
    const plainLeaf = drop && parentSafe && !transformed && (!zoom || zoom === '1' || zoom === 'normal') && (!backdrop || backdrop === 'none')
      && element.namespaceURI === 'http://www.w3.org/1999/xhtml' && (['div', 'span', 'section', 'article'].includes(element.localName) || (element.localName === 'img' && imageContentContained(style)))
      && !hidden && style.visibility !== 'hidden' && style.visibility !== 'collapse' && !/\blist-item\b/.test(style.display)
      && (!content || content === 'normal' || content === 'none') && !element.childNodes.length && element.getClientRects().length > 0
      && style.boxShadow === 'none' && ['none', 'hidden'].includes(style.outlineStyle) && style.borderImageSource === 'none' && filterSource!(element);
    if (drop && plainLeaf) {
      const dx = Number(drop[1]); const dy = Number(drop[2]);
      if (Number.isFinite(dx) && Number.isFinite(dy) && Math.fround(dx) === dx && Math.fround(dy) === dy && Math.abs(dx) <= 2 ** 24 && Math.abs(dy) <= 2 ** 24) {
        const before = view.getComputedStyle(element, '::before').content;
        const after = view.getComputedStyle(element, '::after').content;
        if ((!before || ['none', 'normal'].includes(before)) && (!after || ['none', 'normal'].includes(after))) {
          const rect = element.getBoundingClientRect();
          // Round each operand outward before adding, including negative offsets.
          const translated = { left: Math.floor(rect.left) + Math.floor(dx), top: Math.floor(rect.top) + Math.floor(dy), right: Math.ceil(rect.right) + Math.ceil(dx), bottom: Math.ceil(rect.bottom) + Math.ceil(dy) };
          if (Object.values(translated).every(Number.isSafeInteger)) filters.push(translated);
        }
      }
    }
    let childClip = clip;
    const margin = style.getPropertyValue('overflow-clip-margin');
    if (safe && element !== root && ['hidden', 'clip'].includes(style.overflowX) && ['hidden', 'clip'].includes(style.overflowY) && (!margin || margin === '0px')) {
      const rect = element.getBoundingClientRect();
      if ([rect.left, rect.top, rect.right, rect.bottom].every(Number.isFinite) && rect.width > 0 && rect.height > 0) childClip = { element, rect: { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom } };
    }
    for (const child of element.children) pending.push({ element: child, safe, clip: childClip, hidden });
  }
  return { bounds, outlines, filters, unresolved };
}
