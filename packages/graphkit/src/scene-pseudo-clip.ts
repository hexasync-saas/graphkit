import { isWorkflowNonExpandingFilter } from './scene-ancestor-ink.js';

const adjacentBits = new DataView(new ArrayBuffer(8));
function adjacent(value: number, upward: boolean): number {
  if (value === 0) return upward ? Number.MIN_VALUE : -Number.MIN_VALUE;
  adjacentBits.setFloat64(0, value, false);
  const bits = adjacentBits.getBigUint64(0, false);
  adjacentBits.setBigUint64(0, bits + ((value > 0) === upward ? 1n : -1n), false);
  return adjacentBits.getFloat64(0, false);
}

/** Strict lower bounds on the measured inner reference-box dimensions. */
function innerReferenceSize(style: CSSStyleDeclaration, rect: DOMRect, content: boolean): { width: number; height: number } | undefined {
  const lowerDimension = (dimension: number, names: string[]) => {
    let result = adjacent(dimension, false);
    for (const name of names) {
      const value = /^(\d+(?:\.\d+)?)px$/.exec(style.getPropertyValue(name));
      if (!value) return undefined;
      const width = Number(value[1]); if (!Number.isFinite(width)) return undefined;
      result = adjacent(result - adjacent(width, true), false);
    }
    return Number.isFinite(result) && result > 0 ? result : undefined;
  };
  const width = lowerDimension(rect.width, ['border-left-width', 'border-right-width', ...(content ? ['padding-left', 'padding-right'] : [])]);
  const height = lowerDimension(rect.height, ['border-top-width', 'border-bottom-width', ...(content ? ['padding-top', 'padding-bottom'] : [])]);
  return width === undefined || height === undefined ? undefined : { width, height };
}

function coordinateWithinBorderBox(value: string): boolean {
  const token = /^([+]?(?:\d+(?:\.\d+)?|\.\d+))(px|%)$/i.exec(value);
  if (!token) return false;
  const number = Number(token[1]);
  if (!Number.isFinite(number)) return false;
  const [integer, fraction = ''] = token[1]!.replace(/^\+/, '').split('.');
  const whole = (integer || '0').replace(/^0+/, '') || '0';
  if (token[2]!.toLowerCase() === 'px') return whole === '0' && !/[1-9]/.test(fraction);
  return number < 100 || (whole === '100' && !/[1-9]/.test(fraction));
}

type ExactPercentage = { whole: number; fraction: string };
function exactPercentage(value: string): ExactPercentage | undefined {
  const match = /^\+?(\d*)(?:\.(\d+))?%$/.exec(value);
  if (!match || (!match[1] && !match[2])) return undefined;
  const digits = (match[1] || '0').replace(/^0+/, '') || '0';
  if (digits.length > 3) return undefined;
  const whole = Number(digits); const fraction = match[2] ?? '';
  if (whole > 100 || (whole === 100 && /[1-9]/.test(fraction))) return undefined;
  return { whole, fraction };
}

/** Test radius <= center and radius + center <= 100 without float rounding. */
function percentageRadiusFits(radius: ExactPercentage, center: ExactPercentage): boolean {
  const length = Math.max(radius.fraction.length, center.fraction.length);
  const a = radius.fraction.padEnd(length, '0'); const b = center.fraction.padEnd(length, '0');
  if (radius.whole > center.whole || (radius.whole === center.whole && a > b)) return false;
  let carry = 0; let nonzero = false;
  for (let index = length - 1; index >= 0; index--) {
    const sum = Number(a[index]) + Number(b[index]) + carry;
    nonzero ||= sum % 10 !== 0; carry = sum >= 10 ? 1 : 0;
  }
  const whole = radius.whole + center.whole + carry;
  return whole < 100 || (whole === 100 && !nonzero);
}

/** Closest-side radii remain within the reference box for an interior center. */
export function clippedPseudoRoundShapeWithinBorderBox(value: string, size?: Readonly<{ width: number; height: number }>): boolean {
  const match = /^(circle|ellipse)\(([^()]*)\)$/i.exec(value); if (!match) return false;
  const shape = match[1]!.toLowerCase(); const inner = match[2]!.trim().toLowerCase();
  if (shape === 'ellipse') {
    // Decimal percentages give exact comparisons, including tangency. The
    // horizontal and vertical radii use their respective border-box axes.
    const explicit = /^(\+?(?:\d+(?:\.\d+)?|\.\d+)%)\s+(\+?(?:\d+(?:\.\d+)?|\.\d+)%)(?:\s+at\s+(\+?(?:\d+(?:\.\d+)?|\.\d+)%)\s+(\+?(?:\d+(?:\.\d+)?|\.\d+)%))?$/.exec(inner);
    if (explicit) {
      const rx = exactPercentage(explicit[1]!); const ry = exactPercentage(explicit[2]!);
      const cx = exactPercentage(explicit[3] ?? '50%'); const cy = exactPercentage(explicit[4] ?? '50%');
      return Boolean(rx && ry && cx && cy && percentageRadiusFits(rx, cx) && percentageRadiusFits(ry, cy));
    }
  }
  if (!inner || (shape === 'circle' && inner === 'closest-side') || (shape === 'ellipse' && inner === 'closest-side closest-side')) return true;
  const parts = match[2]!.trim().replace(/^at\s+/i, ' at ').split(/\s+at\s+/i);
  if (parts.length !== 2) return false;
  const radius = parts[0]!.trim().toLowerCase();
  if (radius && radius !== (shape === 'circle' ? 'closest-side' : 'closest-side closest-side')) return false;
  const center = parts[1]!.trim().split(/\s+/);
  return center.length === 2 && center.every((coordinate, index) => {
    if (coordinateWithinBorderBox(coordinate)) return true;
    const px = /^([+]?(?:\d+(?:\.\d+)?|\.\d+))px$/i.exec(coordinate);
    const extent = index === 0 ? size?.width : size?.height;
    // Strict inequality avoids accepting a decimal just outside an edge after
    // conversion to a rounded double. Boundary zero is handled above.
    return Boolean(px && extent !== undefined && Number.isFinite(extent) && Number(px[1]) < extent);
  });
}

/** A nonnegative inset, optionally rounded, cannot escape the HTML border box. */
export function clippedPseudoInsetWithinBorderBox(value: string): boolean {
  const match = /^inset\(([^()]*)\)$/i.exec(value); if (!match) return false;
  const parts = match[1]!.trim().split(/\s+round\s+/i); if (parts.length > 2) return false;
  const lengths = (part: string) => {
    const values = part.trim().split(/\s+/);
    return values.length >= 1 && values.length <= 4 && values.every(value => {
      const token = /^([+]?(?:\d+(?:\.\d+)?|\.\d+))(?:px|%)$/i.exec(value);
      return Boolean(token && Number.isFinite(Number(token[1])));
    });
  };
  if (!lengths(parts[0]!)) return false;
  if (parts.length === 2) {
    const radii = parts[1]!.split('/');
    if (radii.length > 2 || !radii.every(lengths)) return false;
  }
  return true;
}

/** Every polygon edge stays in the convex border box when its vertices do. */
export function clippedPseudoPolygonWithinBorderBox(value: string): boolean {
  const match = /^polygon\(([^()]*)\)$/i.exec(value); if (!match) return false;
  const parts = match[1]!.split(',');
  if (/^\s*(?:evenodd|nonzero)\s*$/i.test(parts[0]!)) parts.shift();
  if (parts.length < 3) return false;
  return parts.every(part => {
    const point = part.trim().split(/\s+/); if (point.length !== 2) return false;
    return point.every(coordinateWithinBorderBox);
  });
}

/** Only known filter primitives are accepted; the outer clip bounds their ink. */
export function clippedPseudoFilterSafe(value: string, document: Document | undefined = globalThis.document): boolean {
  let index = 0; let count = 0;
  let colorProbe: CSSStyleDeclaration | undefined;
  while (index < value.length) {
    while (index < value.length && /[ \t\r\n\f]/.test(value[index]!)) index++;
    if (index === value.length) break;
    const start = index;
    while (/[a-z-]/i.test(value[index] ?? '')) index++;
    if (index === start || value[index++] !== '(') return false;
    let depth = 1;
    while (index < value.length && depth) {
      const char = value[index++]!;
      if (char === '(') depth++;
      else if (char === ')') depth--;
      else if (char === '"' || char === "'" || char === '\\') return false;
    }
    if (depth) return false;
    const item = value.slice(start, index);
    const blur = /^blur\(\s*([+]?(?:\d+(?:\.\d+)?|\.\d+))px\s*\)$/i.exec(item);
    const shadow = /^drop-shadow\((?:rgb\(\s*\d+\s*,\s*\d+\s*,\s*\d+\s*\)|rgba\(\s*\d+\s*,\s*\d+\s*,\s*\d+\s*,\s*(?:0(?:\.\d+)?|1(?:\.0+)?|\.\d+)\s*\))\s+([+-]?(?:\d+(?:\.\d+)?|\.\d+))px\s+([+-]?(?:\d+(?:\.\d+)?|\.\d+))px\s+([+]?(?:\d+(?:\.\d+)?|\.\d+))px\)$/i.exec(item);
    const modernShadow = /^drop-shadow\(((?:color|lab|lch|oklab|oklch)\([a-z0-9+.%/\s-]+\))\s+([+-]?(?:\d+(?:\.\d+)?|\.\d+))px\s+([+-]?(?:\d+(?:\.\d+)?|\.\d+))px\s+([+]?(?:\d+(?:\.\d+)?|\.\d+))px\)$/i.exec(item);
    let modernValid = false;
    if (modernShadow && document && modernShadow.slice(2).every(number => Number.isFinite(Number(number)))) {
      colorProbe ??= document.createElement('span').style;
      colorProbe.removeProperty('color'); colorProbe.setProperty('color', modernShadow[1]!);
      modernValid = Boolean(colorProbe.getPropertyValue('color'));
    }
    if (!(blur && Number.isFinite(Number(blur[1]))) && !(shadow && shadow.slice(1).every(number => Number.isFinite(Number(number)))) && !modernValid && !isWorkflowNonExpandingFilter(item)) return false;
    count++;
    if (index < value.length && !/[ \t\r\n\f]/.test(value[index]!)) return false;
  }
  return count > 0;
}

/** Conservative clipping proof for generated content in a detached measurement scene. */
export function collectWorkflowPseudoClipBoundsEach(
  root: HTMLElement,
  items: readonly { copy: Element; style: string; transformAttested?: boolean }[],
  sourceScroll: (copy: Element) => { left: number; top: number } | undefined,
): (DOMRect | undefined)[] {
  const view = root.ownerDocument.defaultView; if (!view) return items.map(() => undefined);
  type Clip = DOMRect;
  const supported = new Map<Element, { clip?: Clip; containingBlockInsideClip: boolean }>();
  const effectsSafe = (style: CSSStyleDeclaration, clippedPseudo = false, transformAttested = false) => {
    for (const name of ['transform', 'translate', 'rotate', 'scale', 'perspective', 'offset-path', 'filter', 'backdrop-filter', 'box-shadow']) {
      const value = style.getPropertyValue(name);
      if (!value || value === 'none') continue;
      if (name === 'transform' && clippedPseudo && transformAttested) continue;
      // A shadow on the pseudo is painted inside the ancestor's clip; unlike
      // a shadow on that ancestor, it cannot expand the final clipped bounds.
      if (name === 'box-shadow' && clippedPseudo) continue;
      // A pseudo's own filter is bounded by the already-proven outer clip. A
      // filter on the clipping ancestor itself paints after its own clip and
      // therefore cannot use this proof.
      if (name === 'filter' && clippedPseudo && clippedPseudoFilterSafe(value, root.ownerDocument)) continue;
      return false;
    }
    const zoom = style.getPropertyValue('zoom'); if (zoom && zoom !== '1' && zoom !== 'normal') return false;
    return true;
  };
  type Pending = { element: Element; safe: boolean; clip?: Clip; containingBlockInsideClip: boolean };
  const pending: Pending[] = [{ element: root, safe: true, containingBlockInsideClip: false }];
  while (pending.length) {
    const { element, safe, clip, containingBlockInsideClip } = pending.pop()!; const style = view.getComputedStyle(element);
    const contain = style.getPropertyValue('contain').split(/\s+/);
    const positioned = Boolean((style.position && style.position !== 'static') || contain.some(value => ['layout', 'paint', 'content', 'strict'].includes(value)));
    const scroll = sourceScroll(element); const globallySafe = safe && effectsSafe(style) && !['fixed', 'sticky'].includes(style.position) && (!scroll || (scroll.left === 0 && scroll.top === 0));
    let current = globallySafe && !['absolute'].includes(style.position) ? clip : undefined;
    let inside = Boolean(current && (positioned || containingBlockInsideClip));
    const margin = style.getPropertyValue('overflow-clip-margin');
    const paintContained = contain.some(value => ['paint', 'content', 'strict'].includes(value));
    const overflowClipped = ['hidden', 'clip'].includes(style.overflowX) && ['hidden', 'clip'].includes(style.overflowY);
    // Nonnegative inset uses the HTML border box as its reference box, so the
    // measured border rectangle encloses the clip even with rounded corners.
    const clipPath = style.getPropertyValue('clip-path');
    // For HTML, padding and content boxes are contained by the border box.
    // Shape percentages are relative to their own box. For px centers, derive
    // a conservative size for the selected inner box below.
    const boxedShape = /^(.*?)\s+(border-box|padding-box|content-box)$/i.exec(clipPath);
    const shape = boxedShape ? boxedShape[1]! : clipPath;
    const reference = boxedShape?.[2]?.toLowerCase() ?? 'border-box';
    const boxOnly = /^(?:border-box|padding-box|content-box)$/i.test(clipPath);
    const boundedClip = boxOnly || clippedPseudoInsetWithinBorderBox(shape) || clippedPseudoPolygonWithinBorderBox(shape) || clippedPseudoRoundShapeWithinBorderBox(shape);
    const maybeSizedRound = /^(?:circle|ellipse)\(/i.test(shape);
    if (globallySafe && element !== root && element.namespaceURI === 'http://www.w3.org/1999/xhtml' && ['block', 'flow-root'].includes(style.display) && (overflowClipped || paintContained || boundedClip || maybeSizedRound) && (!margin || margin === '0px')) {
      const rect = element.getBoundingClientRect();
      const size = maybeSizedRound && !boundedClip ? (reference === 'border-box' ? rect : innerReferenceSize(style, rect, reference === 'content-box')) : undefined;
      if ([rect.left, rect.top, rect.right, rect.bottom, rect.width, rect.height].every(Number.isFinite) && rect.width > 0 && rect.height > 0 && (overflowClipped || paintContained || boundedClip || (size && clippedPseudoRoundShapeWithinBorderBox(shape, size)))) { current = rect; inside = positioned; }
    }
    supported.set(element, { clip: current, containingBlockInsideClip: inside });
    for (let index = element.children.length - 1; index >= 0; index--) pending.push({ element: element.children[index]!, safe: globallySafe, clip: current, containingBlockInsideClip: inside });
  }
  const result: (DOMRect | undefined)[] = [];
  for (const item of items) {
    if (item.copy.namespaceURI !== 'http://www.w3.org/1999/xhtml' || ['img', 'input', 'video', 'iframe', 'canvas'].includes(item.copy.localName)) { result.push(undefined); continue; }
    const style = root.ownerDocument.createElement('span').style; style.cssText = item.style;
    if ((style.position && !['static', 'absolute'].includes(style.position)) || !effectsSafe(style, true, item.transformAttested)) { result.push(undefined); continue; }
    const state = supported.get(item.copy); const clip = state?.clip; if (!clip) { result.push(undefined); continue; }
    // An absolutely positioned pseudo bypasses overflow clips between it and
    // its containing block. A clip encloses it only when it also encloses that block.
    if (style.position === 'absolute' && !state?.containingBlockInsideClip) { result.push(undefined); continue; }
    result.push(clip);
  }
  return result;
}

/** Returns bounds only when every pseudo has a proven clipping ancestor. */
export function collectWorkflowPseudoClipBounds(root: HTMLElement, items: readonly { copy: Element; style: string; transformAttested?: boolean }[], sourceScroll: (copy: Element) => { left: number; top: number } | undefined): DOMRect[] | undefined {
  const bounds = collectWorkflowPseudoClipBoundsEach(root, items, sourceScroll);
  return bounds.every((bound): bound is DOMRect => bound !== undefined) ? bounds : undefined;
}
