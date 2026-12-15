const floatBits = new DataView(new ArrayBuffer(8));

function floatParts(value: number): { coefficient: bigint; exponent: number } {
  floatBits.setFloat64(0, value); const bits = floatBits.getBigUint64(0);
  const exponent = Number((bits >> 52n) & 2047n); const fraction = bits & ((1n << 52n) - 1n);
  const coefficient = exponent ? (1n << 52n) | fraction : fraction;
  return { coefficient: bits >> 63n ? -coefficient : coefficient, exponent: exponent ? exponent - 1075 : -1074 };
}

/** Compare a * b with c exactly for finite IEEE-754 values. */
export function compareFloatProduct(a: number, b: number, c: number): number {
  if (![a, b, c].every(Number.isFinite)) throw new TypeError('Float product comparison requires finite values.');
  const left = floatParts(a); const right = floatParts(b); const target = floatParts(c);
  const coefficient = left.coefficient * right.coefficient; const exponent = left.exponent + right.exponent;
  const product = exponent > target.exponent ? coefficient << BigInt(exponent - target.exponent) : coefficient;
  const expected = target.exponent > exponent ? target.coefficient << BigInt(target.exponent - exponent) : target.coefficient;
  return product < expected ? -1 : product > expected ? 1 : 0;
}

/** Return NaN when an IEEE addition loses any bits. */
function exactAdd(left: number, right: number): number {
  const sum = left + right; const rightPart = sum - left;
  const error = (left - (sum - rightPart)) + (right - rightPart);
  return Number.isFinite(sum) && error === 0 ? sum : NaN;
}

const probes = new WeakSet<Node>();
/** Register a transient hit-test probe so canvas observers can ignore its insertion and removal. */
export function markHitProbe<T extends Node>(node: T): T { probes.add(node); return node; }
/** True when every node a mutation record adds or removes is a transient hit-test probe. */
export function isHitProbeRecord(record: MutationRecord): boolean {
  return record.type === 'childList' && record.addedNodes.length + record.removedNodes.length > 0 &&
    [...record.addedNodes, ...record.removedNodes].every(node => probes.has(node));
}

/** Native endpoint snapshot used only to certify a translated straight hit path. */
export interface CapturedNativeLine { x1: number; y1: number; x2: number; y2: number }

function integerLine(path: string): number[] | undefined {
  const match = path.match(/^M\s*([+-]?\d+)[ ,]+([+-]?\d+)\s*L\s*([+-]?\d+)[ ,]+([+-]?\d+)$/);
  const values = match?.slice(1).map(Number);
  return values?.every(Number.isSafeInteger) ? values : undefined;
}

/** Return no certificate when SVG geometry cannot be verified without rounding. */
export function captureNativeLine(path: string, element: SVGPathElement): CapturedNativeLine | undefined {
  const values = integerLine(path); if (!values) return;
  try {
    const length = element.getTotalLength(); const first = element.getPointAtLength(0); const last = element.getPointAtLength(length);
    if (first.x !== values[0] || first.y !== values[1] || last.x !== values[2] || last.y !== values[3]) return;
    return { x1: first.x, y1: first.y, x2: last.x, y2: last.y };
  } catch { return; }
}

/**
 * Prove a captured line cannot hit a direct inset, circle, ellipse or polygon clip by querying the current,
 * exactly translated native path. False means the ordinary fallback must decide.
 */
export function excludesTranslatedLineHit(options: {
  saved: CapturedNativeLine; element: SVGPathElement; style: CSSStyleDeclaration;
  scene: HTMLElement; hitRoot: Document | ShadowRoot; matrix: DOMMatrix | SVGMatrix;
  clientX: number; clientY: number;
}): boolean {
  if (certifiedLineExclusion(options)) return true;
  // A view-box clip does not follow a translated path, and the dyadic certificate above needs integer client
  // coordinates. For the undecided view-box case, ask the engine directly with a probe of the captured geometry.
  return /^(?:inset|circle|ellipse|polygon)\(.*\)\s+view-box$/i.test(options.style.clipPath) && viewBoxProbeExcludes(options);
}

function certifiedLineExclusion(options: Parameters<typeof excludesTranslatedLineHit>[0]): boolean {
  const { saved, element, style, scene, hitRoot, matrix, clientX, clientY } = options;
  const owner = element.ownerSVGElement; const view = element.ownerDocument.defaultView;
  if (!view || !owner || typeof owner.getIntersectionList !== 'function' || !/^(?:inset|circle|ellipse|polygon)\(.*\)(?:\s+view-box)?$/i.test(style.clipPath) ||
    (style.strokeDasharray && style.strokeDasharray !== 'none') || style.pointerEvents !== 'stroke' || style.stroke === 'none' || style.opacity !== '1') return false;
  try {
    const sceneStyle = view.getComputedStyle(scene);
    if (sceneStyle.pointerEvents !== 'auto' || sceneStyle.visibility !== 'visible' || sceneStyle.translate !== 'none' || sceneStyle.rotate !== 'none' || sceneStyle.scale !== 'none' || sceneStyle.offsetPath !== 'none' || sceneStyle.zoom !== '1') return false;
    const sceneTransform = (scene.computedStyleMap().get('transform') as CSSTransformValue).toMatrix();
    if (sceneTransform.a !== matrix.a || sceneTransform.d !== matrix.d || !sceneTransform.is2D || (!Number.isFinite(sceneTransform.a) || sceneTransform.a <= 0) || sceneTransform.d !== sceneTransform.a || sceneTransform.b !== 0 || sceneTransform.c !== 0 || ![sceneTransform.e, sceneTransform.f].every(Number.isSafeInteger)) return false;
    for (let node: Element | null = element; node;) {
      const value = view.getComputedStyle(node);
      if (node !== scene && (value.transform !== 'none' || value.translate !== 'none' || value.rotate !== 'none' || value.scale !== 'none' || value.offsetPath !== 'none' || value.zoom !== '1')) return false;
      const tree = node.getRootNode(); node = node.parentElement ?? (tree instanceof view.ShadowRoot ? tree.host : null);
    }
    let ancestor: Element | null = element.parentElement;
    while (ancestor && ancestor !== scene) {
      const value = view.getComputedStyle(ancestor);
      if (value.clipPath !== 'none' || (ancestor instanceof view.SVGElement && value.overflow !== 'visible')) return false;
      ancestor = ancestor.parentElement;
    }
    if (ancestor !== scene) return false;
    const computed = style.getPropertyValue('d').trim().match(/^path\((["'])(.*?)\1\)$/)?.[2];
    const current = computed && integerLine(computed); if (!current) return false;
    if ((!Number.isFinite(matrix.a) || matrix.a <= 0) || matrix.d !== matrix.a || matrix.b !== 0 || matrix.c !== 0 || ![matrix.e, matrix.f, clientX, clientY].every(Number.isSafeInteger)) return false;
    const length = element.getTotalLength(); const first = element.getPointAtLength(0); const last = element.getPointAtLength(length);
    if (first.x !== current[0] || first.y !== current[1] || last.x !== current[2] || last.y !== current[3]) return false;
    const dx = first.x - saved.x1; const dy = first.y - saved.y1;
    // A view-box clip is viewport-relative and does not follow a translated path.
    if (/\s+view-box$/i.test(style.clipPath) && (dx !== 0 || dy !== 0)) return false;
    if (![dx, dy].every(Number.isSafeInteger) || last.x - saved.x2 !== dx || last.y - saved.y2 !== dy) return false;
    const scaledX = dx * matrix.a; const scaledY = dy * matrix.a;
    if (![scaledX, scaledY].every(Number.isFinite) || compareFloatProduct(matrix.a, dx, scaledX) !== 0 || compareFloatProduct(matrix.a, dy, scaledY) !== 0) return false;
    const mappedX = exactAdd(clientX, scaledX); const mappedY = exactAdd(clientY, scaledY);
    if (![mappedX, mappedY].every(Number.isFinite) || !hitRoot.elementsFromPoint(mappedX, mappedY).includes(scene)) return false;
    const rootMatrix = owner.getScreenCTM();
    if (!rootMatrix || rootMatrix.a !== matrix.a || rootMatrix.b !== matrix.b || rootMatrix.c !== matrix.c || rootMatrix.d !== matrix.d || rootMatrix.e !== matrix.e || rootMatrix.f !== matrix.f) return false;
    const screenX = exactAdd(mappedX, -rootMatrix.e); const screenY = exactAdd(mappedY, -rootMatrix.f);
    if (![screenX, screenY].every(Number.isFinite)) return false;
    const x = screenX / matrix.a; const y = screenY / matrix.a;
    if (![x, y].every(Number.isFinite)) return false;
    const radius = 2 / matrix.a;
    if (![x - radius, y - radius, x + radius, y + radius].every(Number.isFinite)) return false;
    const rect = owner.createSVGRect(); rect.x = x - radius; rect.y = y - radius; rect.width = radius * 2; rect.height = radius * 2;
    // SVGRect may narrow to float32. Require the actual assigned rect to contain the point.
    const right = exactAdd(rect.x, rect.width); const bottom = exactAdd(rect.y, rect.height);
    if (![rect.x, rect.y, rect.width, rect.height, right, bottom].every(Number.isFinite) || rect.width <= 0 || rect.height <= 0 ||
      compareFloatProduct(rect.x, matrix.a, screenX) >= 0 || compareFloatProduct(right, matrix.a, screenX) <= 0 ||
      compareFloatProduct(rect.y, matrix.a, screenY) >= 0 || compareFloatProduct(bottom, matrix.a, screenY) <= 0) return false;
    return !Array.from(owner.getIntersectionList(rect, null)).includes(element);
  } catch { return false; }
}

/**
 * A translated path cannot test a fixed `view-box` clip at a mapped point. Instead, hit-test a transient sibling
 * that has the captured geometry, the same stroke and the same clip in the same SVG viewport. Chromium then
 * resolves the clip region with the same arithmetic it uses for the real path, so no read-back viewport value
 * or rounding bound is involved. False means the ordinary fallback must decide.
 */
function viewBoxProbeExcludes(options: { saved: CapturedNativeLine; element: SVGPathElement; style: CSSStyleDeclaration; scene: HTMLElement; hitRoot: Document | ShadowRoot; clientX: number; clientY: number }): boolean {
  const { saved, element, style, scene, hitRoot, clientX, clientY } = options;
  const parent = element.parentNode; const view = element.ownerDocument.defaultView;
  if (!parent || !view || style.pointerEvents !== 'stroke' || (style.strokeDasharray && style.strokeDasharray !== 'none') ||
    ['transform', 'translate', 'rotate', 'scale'].some(name => style.getPropertyValue(name) !== 'none') || ![saved.x1, saved.y1, saved.x2, saved.y2].every(Number.isSafeInteger) || ![clientX, clientY].every(Number.isFinite)) return false;
  const d = `M${saved.x1} ${saved.y1} L${saved.x2} ${saved.y2}`;
  const probe = markHitProbe(element.ownerDocument.createElementNS('http://www.w3.org/2000/svg', 'path'));
  probe.setAttribute('d', d); probe.setAttribute('aria-hidden', 'true');
  const copied = ['stroke-width', 'stroke-linecap', 'stroke-linejoin', 'stroke-miterlimit', 'vector-effect', 'clip-path'] as const;
  for (const name of copied) probe.style.setProperty(name, style.getPropertyValue(name), 'important');
  for (const [name, value] of [['d', `path("${d}")`], ['fill', 'none'], ['stroke', 'transparent'], ['stroke-dasharray', 'none'], ['pointer-events', 'stroke'], ['visibility', 'visible'], ['display', 'inline'], ['transform', 'none'], ['translate', 'none'], ['rotate', 'none'], ['scale', 'none'], ['marker', 'none']] as const) probe.style.setProperty(name, value, 'important');
  try {
    parent.insertBefore(probe, element.nextSibling);
    const actual = view.getComputedStyle(probe);
    if (copied.some(name => actual.getPropertyValue(name) !== style.getPropertyValue(name)) || actual.pointerEvents !== 'stroke' || actual.visibility !== 'visible' || actual.display === 'none' || actual.transform !== 'none' || String(integerLine(actual.getPropertyValue('d').trim().match(/^path\((["'])(.*?)\1\)$/)?.[2] ?? '')) !== String([saved.x1, saved.y1, saved.x2, saved.y2])) return false;
    const first = probe.getPointAtLength(0); const last = probe.getPointAtLength(probe.getTotalLength());
    if (first.x !== saved.x1 || first.y !== saved.y1 || last.x !== saved.x2 || last.y !== saved.y2) return false;
    const stack = hitRoot.elementsFromPoint(clientX, clientY);
    // Require the scene in the stack so an ancestor clip or foreign overlay never turns into an exclusion.
    return stack.includes(scene) && !stack.includes(probe);
  } catch { return false; } finally { probe.remove(); }
}

/**
 * Captured-geometry hit test for any path shape (dashed, curved, self-transformed, clipped). The source semantics
 * are the native hit of the edge as it was rendered when the drag began. A shallow clone of the live hit path keeps
 * its attributes, class and inline style, so every author rule, clip, dash, transform box and origin resolves as
 * for the original; only `d` is put back to the captured geometry. The clone is inserted next to the original in
 * the same SVG viewport, queried with the engine's own hit testing and removed in `finally`.
 * Returns undefined when the path has no clip, dash or own transform (the Path2D test is then exact) or when the
 * engine cannot be asked faithfully (a host rule overrides the captured `d`, the scene is not hit, a throw).
 */
export function capturedPathHit(options: { path: string; element: SVGPathElement; scene: HTMLElement; hitRoot: Document | ShadowRoot; clientX: number; clientY: number }): boolean | undefined {
  const { path, element, scene, hitRoot, clientX, clientY } = options;
  const parent = element.parentNode; const view = element.ownerDocument.defaultView;
  if (!parent || !view || ![clientX, clientY].every(Number.isFinite)) return undefined;
  const style = view.getComputedStyle(element);
  const shaped = style.clipPath !== 'none' || (!!style.strokeDasharray && style.strokeDasharray !== 'none') || ['transform', 'translate', 'rotate', 'scale'].some(name => { const value = style.getPropertyValue(name); return !!value && value !== 'none'; });
  if (!shaped) return undefined;
  const probe = markHitProbe(element.cloneNode(false) as SVGPathElement);
  probe.removeAttribute('id'); probe.removeAttribute('tabindex'); probe.setAttribute('aria-hidden', 'true');
  probe.setAttribute('d', path); probe.style.setProperty('d', `path("${path}")`, 'important'); probe.style.setProperty('marker', 'none', 'important');
  try {
    parent.insertBefore(probe, element.nextSibling);
    const specified = probe.style.getPropertyValue('d'); const actual = view.getComputedStyle(probe);
    if (!specified || actual.getPropertyValue('d') !== specified || actual.pointerEvents !== style.pointerEvents || actual.visibility !== style.visibility || actual.clipPath !== style.clipPath || actual.strokeDasharray !== style.strokeDasharray || actual.strokeWidth !== style.strokeWidth) return undefined;
    const stack = hitRoot.elementsFromPoint(clientX, clientY);
    // Require the scene in the stack so an ancestor clip or foreign overlay never turns into a decision.
    if (!stack.includes(scene)) return undefined;
    return stack.includes(probe);
  } catch { return undefined; } finally { probe.remove(); }
}
