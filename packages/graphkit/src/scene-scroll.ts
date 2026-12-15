export interface WorkflowScrollSnapshot {
  left: number; top: number; clientWidth: number; clientHeight: number; scrollWidth: number; scrollHeight: number;
}
export interface WorkflowScrollRect { left: number; top: number; width: number; height: number }

export function isBinaryPowerOfTwo(value: number): boolean {
  if (!Number.isFinite(value) || value <= 0) return false;
  const bytes = new DataView(new ArrayBuffer(8)); bytes.setFloat64(0, value, false);
  const bits = bytes.getBigUint64(0, false); const fraction = bits & ((1n << 52n) - 1n); const exponent = (bits >> 52n) & 0x7ffn;
  return exponent === 0n ? fraction !== 0n && (fraction & (fraction - 1n)) === 0n : fraction === 0n;
}


// Check the actual dyadic values, rather than trusting a rounded floating-point product.
function floatParts(value: number): { coefficient: bigint; exponent: number } {
  const bytes = new DataView(new ArrayBuffer(8)); bytes.setFloat64(0, value, false);
  const bits = bytes.getBigUint64(0, false); const exponent = Number((bits >> 52n) & 0x7ffn);
  const coefficient = (bits & ((1n << 52n) - 1n)) | (exponent === 0 ? 0n : 1n << 52n);
  return { coefficient: bits >> 63n ? -coefficient : coefficient, exponent: exponent === 0 ? -1074 : exponent - 1075 };
}
function dyadicEqual(a: { coefficient: bigint; exponent: number }, b: { coefficient: bigint; exponent: number }): boolean {
  const exponent = Math.min(a.exponent, b.exponent);
  return (a.coefficient << BigInt(a.exponent - exponent)) === (b.coefficient << BigInt(b.exponent - exponent));
}
export function divideScrollCoordinateExactly(value: number, scale: number): number | undefined {
  const result = value / scale;
  if (!Number.isFinite(value) || !Number.isFinite(scale) || scale <= 0 || !Number.isFinite(result)) return undefined;
  const a = floatParts(value), b = floatParts(scale), c = floatParts(result);
  return dyadicEqual(a, { coefficient: b.coefficient * c.coefficient, exponent: b.exponent + c.exponent }) ? result : undefined;
}
export function subtractScrollCoordinateExactly(value: number, origin: number): number | undefined {
  const result = value - origin;
  if (!Number.isFinite(value) || !Number.isFinite(origin) || !Number.isFinite(result)) return undefined;
  const a = floatParts(value), b = floatParts(origin), c = floatParts(result);
  const exponent = Math.min(b.exponent, c.exponent);
  return dyadicEqual(a, { coefficient: (b.coefficient << BigInt(b.exponent - exponent)) + (c.coefficient << BigInt(c.exponent - exponent)), exponent }) ? result : undefined;
}

/** Verify a uniform scene scale before normalizing screen rects. */
export function workflowScrollScreenScale(scene: HTMLElement, style: CSSStyleDeclaration, view: Window & typeof globalThis): number | undefined {
  const simple = (value: CSSStyleDeclaration) => ['translate', 'rotate', 'scale', 'perspective', 'offset-path'].every(name => { const property = value.getPropertyValue(name); return !property || property === 'none'; }) && ['', '1', 'normal'].includes(value.getPropertyValue('zoom'));
  if (!simple(style)) return undefined;
  let ancestor: Element | null = scene.parentElement;
  if (!ancestor) { const root = scene.getRootNode(); if (root.nodeType === 11 && 'host' in root) ancestor = (root as ShadowRoot).host; }
  while (ancestor) {
    const current = view.getComputedStyle(ancestor); const transform = current.getPropertyValue('transform');
    if (!simple(current) || (transform && transform !== 'none')) return undefined;
    const parent = ancestor.parentElement; const root = ancestor.getRootNode();
    ancestor = parent ?? (root.nodeType === 11 && 'host' in root ? (root as ShadowRoot).host : null);
  }
  const transform = style.getPropertyValue('transform'); if (!transform || transform === 'none') return 1;
  // CSSOM serializes matrix coefficients with limited precision. Typed OM
  // retains the computed transform values; without it we cannot certify scale.
  const typedScene = scene as unknown as { computedStyleMap?: () => { get: (name: string) => { toMatrix?: () => DOMMatrixReadOnly } | undefined } };
  let matrix: DOMMatrixReadOnly;
  try {
    const typedTransform = typedScene.computedStyleMap?.().get('transform');
    if (!typedTransform?.toMatrix) return undefined;
    matrix = typedTransform.toMatrix();
  } catch { return undefined; }
  const scale = matrix.a;
  if (!matrix.is2D || matrix.b !== 0 || matrix.c !== 0 || matrix.d !== scale || (!Number.isFinite(scale) || scale <= 0)) return undefined;
  if (scale === 1) return 1;
  for (const name of ['width', 'height', 'border-top-width', 'border-right-width', 'border-bottom-width', 'border-left-width', 'padding-top', 'padding-right', 'padding-bottom', 'padding-left']) {
    const value = style.getPropertyValue(name); if (!/^\d+px$/.test(value)) return undefined;
  }
  const rect = scene.getBoundingClientRect();
  if (scene.offsetWidth <= 0 || scene.offsetHeight <= 0 || rect.width !== scene.offsetWidth * scale || rect.height !== scene.offsetHeight * scale) return undefined;
  return scale;
}

/** Restore a strictly verified subset without inserting wrappers or changing the live scene. */
export function restoreWorkflowScroll(
  root: HTMLElement,
  originalForCopy: WeakMap<Element, Element>,
  sourceScroll: WeakMap<Element, WorkflowScrollSnapshot>,
  sourceRects: WeakMap<Element, WorkflowScrollRect>,
  sourceChildren: WeakMap<Element, Element[]>,
  sourceStyles: WeakMap<Element, CSSStyleDeclaration>,
  pseudoStyles: WeakMap<Element, Map<string, CSSStyleDeclaration>>,
  safeStylesheets: boolean,
): void {
  type Owner = { copy: Element; source: Element; offset: WorkflowScrollSnapshot; sticky: boolean };
  type Frame = { element: Element; owner?: Owner };
  const pending: Frame[] = [{ element: root }];
  const shifts: { element: HTMLElement; left: number; top: number; sticky?: boolean }[] = [];
  const rectangles = new WeakMap<Element, DOMRect>();
  const rectangle = (element: Element) => { let value = rectangles.get(element); if (!value) { value = element.getBoundingClientRect(); rectangles.set(element, value); } return value; };
  const clearInsets = (style: CSSStyleDeclaration) => { for (const name of Array.from(style)) if (name.startsWith('inset') || ['top', 'right', 'bottom', 'left'].includes(name)) style.removeProperty(name); };
  const fail = () => { throw new Error('Cannot preserve this scrolled workflow scene.'); };
  const inactivePseudo = (source: Element) => {
    const pseudos = pseudoStyles.get(source); if (!pseudos?.has('::before') || !pseudos.has('::after')) return false;
    return ['::before', '::after'].every(name => { const style = pseudos.get(name)!; const content = style.getPropertyValue('content'); return !content || content === 'none' || content === 'normal' || style.display === 'none' || style.visibility === 'hidden'; });
  };
  while (pending.length) {
    const { element, owner } = pending.pop()!;
    const style = (element as HTMLElement).style;
    if (style?.display === 'none' || style?.opacity === '0') continue;
    const source = originalForCopy.get(element);
    if (!source) {
      if (owner) fail();
      for (let index = element.children.length - 1; index >= 0; index--) pending.push({ element: element.children[index]! });
      continue;
    }
    // A copy can map to a source that was never captured as a scroll
    // candidate (for example shadow gradient or <use> copies outside the
    // captured originals). Its offset is unknown, so refuse the export.
    const offset = sourceScroll.get(source) ?? fail();
    const scrolled = offset.left !== 0 || offset.top !== 0;
    const pinned = Boolean(owner?.sticky && element.parentElement === owner.copy && style?.position === 'sticky');
    if (scrolled && (!safeStylesheets || element === root || element.namespaceURI !== 'http://www.w3.org/1999/xhtml')) fail();
    if (owner || scrolled) {
      if (!style || element.namespaceURI !== 'http://www.w3.org/1999/xhtml' || !inactivePseudo(source)) fail();
      const sourceStyle = sourceStyles.get(source); if (!sourceStyle) fail();
      for (const name of ['display', 'position', 'z-index', 'overflow-x', 'overflow-y', 'isolation', 'transform', 'translate', 'rotate', 'scale', 'filter', 'backdrop-filter', 'mix-blend-mode']) if (style.getPropertyValue(name) !== sourceStyle!.getPropertyValue(name)) fail();
      if ([...element.childNodes].some(child => child.nodeType === 3 && (child.nodeValue?.length ?? 0) > 0) && scrolled) fail();
      const expected = sourceChildren.get(source) ?? [];
      if (expected.length !== element.children.length || [...element.children].some((child, index) => originalForCopy.get(child) !== expected[index])) fail();
      if (owner) {
        for (const [name, allowed] of [['position', pinned ? ['sticky'] : ['static']], ['z-index', ['auto']], ['transform', ['none']], ['translate', ['none']], ['rotate', ['none']], ['scale', ['none']], ['filter', ['none']], ['backdrop-filter', ['none']], ['mix-blend-mode', ['normal']]] as const) {
          const value = style.getPropertyValue(name); if (value && !allowed.includes(value as never)) fail();
        }
        // A positioned child and a pre-existing stacking context paint in a
        // different phase from static siblings. With siblings present, prove
        // the subtree flat before changing that paint order.
        if (owner.sticky || owner.copy.children.length > 1) for (const [name, allowed] of [['opacity', ['1']], ['isolation', ['auto']], ['contain', ['none']], ['will-change', ['auto']], ['clip-path', ['none']], ['mask-image', ['none']], ['mask-border-source', ['none']], ['-webkit-mask-box-image-source', ['none']], ['perspective', ['none']], ['container-type', ['normal']], ['transform-style', ['flat']], ['backface-visibility', ['visible']]] as const) {
          const value = style.getPropertyValue(name); if (value && !allowed.includes(value as never)) fail();
        }
        const animation = style.getPropertyValue('animation-name');
        const transition = style.getPropertyValue('transition-duration');
        if ((animation && animation.split(',').some(value => value.trim() !== 'none')) || (transition && transition.split(',').some(value => !/^0(?:\.0+)?s$/.test(value.trim())))) fail();
        const sourceRect = sourceRects.get(source); const ownerSource = sourceRects.get(owner.source);
        if (!sourceRect || !ownerSource) fail();
        const rect = rectangle(element); const ownerRect = rectangle(owner.copy);
        if (rect.width !== sourceRect!.width || rect.height !== sourceRect!.height) fail();
        if (pinned) {
          const attribute = element.getAttribute('style'); let normal: DOMRect;
          try {
            clearInsets(style); style.setProperty('position', 'relative', 'important'); style.setProperty('left', '0px', 'important'); style.setProperty('top', '0px', 'important');
            normal = element.getBoundingClientRect();
          } finally { if (attribute === null) element.removeAttribute('style'); else element.setAttribute('style', attribute); }
          const left = sourceRect!.left - ownerSource!.left - (normal!.left - ownerRect.left);
          const top = sourceRect!.top - ownerSource!.top - (normal!.top - ownerRect.top);
          if (normal!.width !== rect.width || normal!.height !== rect.height || !Number.isSafeInteger(left) || !Number.isSafeInteger(top)) fail();
          shifts.push({ element: element as HTMLElement, left, top, sticky: true });
        } else if (rect.left - ownerRect.left !== sourceRect!.left - ownerSource!.left + owner.offset.left || rect.top - ownerRect.top !== sourceRect!.top - ownerSource!.top + owner.offset.top) fail();
      }
      if (scrolled) {
        // A scrollbar-width:none scroller has no native scrollbar to
        // reproduce. Hidden overflow keeps its clipping while the children
        // are shifted below; verify both captured and projected styles first.
        if (sourceStyle!.getPropertyValue('scrollbar-width') === 'none' && style.getPropertyValue('scrollbar-width') === 'none') {
          for (const axis of ['overflow-x', 'overflow-y']) {
            const overflow = style.getPropertyValue(axis);
            if (overflow === 'auto' || overflow === 'scroll') style.setProperty(axis, 'hidden', 'important');
          }
        } else if (['auto', 'thin'].includes(sourceStyle!.getPropertyValue('scrollbar-width')) && sourceStyle!.getPropertyValue('scrollbar-width') === style.getPropertyValue('scrollbar-width')
          && sourceStyle!.getPropertyValue('scrollbar-gutter') === 'auto' && style.getPropertyValue('scrollbar-gutter') === 'auto') {
          // A default-width scrollbar on an `auto` axis is painted only when
          // the browser decides it is needed, and integer client/scroll sizes
          // alone cannot prove it absent (fractional overflow, overlay
          // scrollbars). First probe whether the clone reserves space for
          // this scrollbar (classic, not overlay) by forcing `scroll`. For a
          // classic scrollbar the axis becomes hidden and the border box must
          // match the source. The guard that rejects a scrollbar the source
          // painted is the clientWidth/clientHeight equality with the captured
          // snapshot after this block: a painted classic scrollbar reduced
          // the source client box, which the hidden clone does not. Overlay
          // scrollbars leave the axis `auto`, so the overflow check there
          // refuses the export.
          const axes = (['overflow-x', 'overflow-y'] as const).map(axis => [axis, style.getPropertyValue(axis)] as const);
          if (axes.every(([, value]) => value === 'auto' || value === 'hidden') && axes.some(([, value]) => value === 'auto')) {
            const html = element as HTMLElement; const attribute = element.getAttribute('style');
            let classic = true;
            try {
              for (const [axis] of axes) style.setProperty(axis, 'hidden', 'important');
              const width = html.clientWidth; const height = html.clientHeight;
              for (const [axis, value] of axes) {
                if (value !== 'auto') continue;
                style.setProperty(axis, 'scroll', 'important');
                const gutter = axis === 'overflow-x' ? height - html.clientHeight : width - html.clientWidth;
                style.setProperty(axis, 'hidden', 'important');
                if (!(gutter > 0)) classic = false;
              }
            } finally { if (attribute === null) element.removeAttribute('style'); else element.setAttribute('style', attribute); }
            if (classic) {
              for (const [axis, value] of axes) if (value === 'auto') style.setProperty(axis, 'hidden', 'important');
              const box = element.getBoundingClientRect(); const sourceBox = sourceRects.get(source);
              if (!sourceBox || box.width !== sourceBox.width || box.height !== sourceBox.height) fail();
            }
          }
        }
        if (!Number.isInteger(offset.left) || !Number.isInteger(offset.top) || style.display !== 'block' || style.overflowX !== 'hidden' || style.overflowY !== 'hidden' || style.isolation !== 'isolate') fail();
        if (element.clientWidth !== offset.clientWidth || element.clientHeight !== offset.clientHeight || element.scrollWidth !== offset.scrollWidth || element.scrollHeight !== offset.scrollHeight) fail();
        for (const child of element.children) {
          const childStyle = (child as HTMLElement).style;
          if (!childStyle || !['block', 'flow-root'].includes(childStyle.display) || (childStyle.cssFloat && childStyle.cssFloat !== 'none')) fail();
          if (childStyle.position !== 'sticky') shifts.push({ element: child as HTMLElement, left: -offset.left, top: -offset.top });
        }
      }
    }
    const nextOwner = scrolled ? { copy: element, source, offset, sticky: [...element.children].some(child => (child as HTMLElement).style?.position === 'sticky') } : pinned && owner ? { copy: element, source, offset: { ...owner.offset, left: 0, top: 0 }, sticky: true } : owner;
    for (let index = element.children.length - 1; index >= 0; index--) pending.push({ element: element.children[index]!, owner: nextOwner });
  }
  for (const shift of shifts) {
    const { element } = shift;
    const { left, top } = shift;
    clearInsets(element.style);
    element.style.setProperty('position', 'relative', 'important');
    element.style.setProperty('left', `${left}px`, 'important'); element.style.setProperty('top', `${top}px`, 'important');
    if (shift.sticky) element.style.setProperty('z-index', '1', 'important');
  }
}
