const svgNamespace = 'http://www.w3.org/2000/svg';
const allowedElements = new Set(['marker', 'g', 'path', 'polygon', 'polyline', 'circle', 'ellipse', 'line', 'rect', 'title', 'desc', 'linearGradient', 'radialGradient', 'stop', 'defs', 'symbol', 'use', 'pattern', 'mask', 'clipPath', 'filter', 'feGaussianBlur', 'feOffset', 'feColorMatrix', 'feBlend', 'feComposite', 'feFlood', 'feMerge', 'feMergeNode', 'feDropShadow', 'feComponentTransfer', 'feFuncR', 'feFuncG', 'feFuncB', 'feFuncA', 'feMorphology', 'feDisplacementMap', 'feTurbulence', 'feTile', 'feConvolveMatrix', 'feDiffuseLighting', 'feSpecularLighting', 'feDistantLight', 'fePointLight', 'feSpotLight', 'feImage']);
const allowedAttributes = new Set(['id', 'class', 'display', 'visibility', 'viewBox', 'refX', 'refY', 'markerWidth', 'markerHeight', 'markerUnits', 'orient', 'preserveAspectRatio', 'd', 'points', 'x', 'y', 'x1', 'x2', 'y1', 'y2', 'cx', 'cy', 'fx', 'fy', 'fr', 'r', 'rx', 'ry', 'width', 'height', 'transform', 'fill', 'fill-opacity', 'fill-rule', 'stroke', 'stroke-width', 'stroke-opacity', 'stroke-linecap', 'stroke-linejoin', 'stroke-miterlimit', 'stroke-dasharray', 'stroke-dashoffset', 'opacity', 'vector-effect', 'color', 'style', 'aria-hidden', 'role', 'gradientUnits', 'gradientTransform', 'spreadMethod', 'offset', 'stop-color', 'stop-opacity', 'href', 'filter', 'mask', 'clip-path', 'marker-start', 'marker-mid', 'marker-end', 'patternUnits', 'patternContentUnits', 'patternTransform', 'maskUnits', 'maskContentUnits', 'mask-type', 'clipPathUnits', 'filterUnits', 'primitiveUnits', 'in', 'in2', 'result', 'stdDeviation', 'dx', 'dy', 'mode', 'operator', 'k1', 'k2', 'k3', 'k4', 'type', 'values', 'flood-color', 'flood-opacity', 'slope', 'intercept', 'amplitude', 'exponent', 'tableValues', 'radius', 'scale', 'xChannelSelector', 'yChannelSelector', 'transform-origin', 'baseFrequency', 'numOctaves', 'seed', 'stitchTiles', 'kernelMatrix', 'order', 'divisor', 'bias', 'targetX', 'targetY', 'edgeMode', 'preserveAlpha', 'kernelUnitLength', 'diffuseConstant', 'lighting-color', 'surfaceScale', 'specularConstant', 'specularExponent', 'azimuth', 'elevation', 'pointsAtX', 'pointsAtY', 'pointsAtZ', 'limitingConeAngle']);
const allowedStyle = new Set(['fill', 'fill-opacity', 'fill-rule', 'stroke', 'stroke-width', 'stroke-opacity', 'stroke-linecap', 'stroke-linejoin', 'stroke-miterlimit', 'stroke-dasharray', 'stroke-dashoffset', 'opacity', 'vector-effect', 'color', 'stop-color', 'stop-opacity', 'filter', 'mask', 'clip-path', 'marker-start', 'marker-mid', 'marker-end', 'flood-color', 'flood-opacity', 'lighting-color', 'transform', 'transform-origin']);
// Rendering visibility is resolved from the source cascade but stays out of the inline-style conversion.
const renderedVisibility = ['display', 'visibility'];
const paintProperties = new Set(['fill', 'stroke', 'filter', 'mask', 'mask-image', 'clip-path', 'marker-start', 'marker-mid', 'marker-end']);
const inheritedStyle = new Set(['fill', 'fill-opacity', 'fill-rule', 'stroke', 'stroke-width', 'stroke-opacity', 'stroke-linecap', 'stroke-linejoin', 'stroke-miterlimit', 'stroke-dasharray', 'stroke-dashoffset', 'color', 'stop-color', 'stop-opacity', 'flood-color', 'flood-opacity', 'visibility']);
export type WorkflowSvgDependencyKind = 'paint' | 'filter' | 'mask' | 'clip' | 'use' | 'gradient' | 'pattern' | 'marker';
type DependencyKind = WorkflowSvgDependencyKind;
export function parseWorkflowSvgPaintReference(property: string, value: string): { id: string; kind: WorkflowSvgDependencyKind; required: boolean } | undefined {
  if (!/url\s*\(/i.test(value)) return undefined;
  const match = /^(url\(\s*(?:"#[^"\\]*"|'#[^'\\]*'|#[^\s)'"\\]+)\s*\))(?:\s+(.+))?$/i.exec(value.trim());
  if (!match) throw new Error(`Unsupported SVG ${property} reference.`);
  const id = parseWorkflowMarkerReference(match[1]); const fallback = match[2];
  if (!id || (fallback && (!['fill', 'stroke'].includes(property) || /[;{}]|url\s*\(/i.test(fallback)))) throw new Error(`Unsupported SVG ${property} fallback.`);
  return { id, kind: property === 'filter' ? 'filter' : property === 'mask' || property === 'mask-image' ? 'mask' : property === 'clip-path' ? 'clip' : property.startsWith('marker-') ? 'marker' : 'paint', required: !fallback };
}
type Dependency = { id: string; kind: DependencyKind; required: boolean; useElement?: Element };
const declarativeUseElements = new Set(['g', 'path', 'polygon', 'polyline', 'circle', 'ellipse', 'line', 'rect', 'title', 'desc', 'defs', 'symbol', 'use']);
export class WorkflowDeclarativeUseUnsupportedError extends Error {}
const unsafeValue = /[<>\\@\u0000-\u001f\u007f]|(?:var|image|image-set|cross-fade|paint|expression)\s*\(/i;

/** Parse the exact local CSS marker URL forms emitted by browsers and the workflow marker resolver. */
export function parseWorkflowMarkerReference(value: string | null | undefined): string | undefined {
  if (value == null || value.trim() === '' || value.trim() === 'none') return undefined;
  const match = /^url\(\s*(?:"(#(?:[^"\\]|\\.)*)"|'(#(?:[^'\\]|\\.)*)'|(#(?:[^\s)'"\\]|\\.)+))\s*\)$/i.exec(value.trim());
  const fragment = match?.[1] ?? match?.[2] ?? match?.[3];
  if (!fragment || fragment.includes('\\')) throw new TypeError('Marker reference must be a local, percent-encoded fragment.');
  let id: string;
  try { id = decodeURIComponent(fragment.slice(1)); } catch { throw new TypeError('Invalid marker reference encoding.'); }
  if (!id || /[\u0000-\u001f\u007f]/.test(id)) throw new TypeError('Invalid marker reference ID.');
  return id;
}

function safeDefinitionClone(definition: Element, declarativeUse = false, styled?: ReadonlySet<Element>): { clone: Element; dependencies: Dependency[] } {
  if (definition.namespaceURI !== svgNamespace || !allowedElements.has(definition.localName)) throw new TypeError('Marker definition must be supported SVG.');
  const clone = definition.cloneNode(true) as Element; const originals = [definition, ...definition.querySelectorAll('*')]; const copies = [clone, ...clone.querySelectorAll('*')];
  const dependencies: Dependency[] = [];
  const safeValue = (name: string, value: string): string => {
    if (unsafeValue.test(value)) throw new Error(`Unsafe marker attribute: ${name}.`);
    if (/url\s*\(/i.test(value)) {
      if (declarativeUse) throw new WorkflowDeclarativeUseUnsupportedError('Unsupported declarative SVG paint dependency.');
      if (!paintProperties.has(name)) throw new Error(`Unsupported marker reference: ${name}.`);
      const match = /^(url\(\s*(?:"#[^"\\]*"|'#[^'\\]*'|#[^\s)'"\\]+)\s*\))(?:\s+(.+))?$/i.exec(value.trim());
      if (!match) throw new Error(`Marker reference must be local: ${name}.`);
      const id = parseWorkflowMarkerReference(match[1]); if (!id) throw new Error(`Invalid marker reference: ${name}.`);
      const fallback = match[2];
      if (fallback && (!['fill', 'stroke'].includes(name) || unsafeValue.test(fallback) || /url\s*\(|[;{}]/i.test(fallback))) throw new Error(`Invalid marker paint fallback: ${name}.`);
      dependencies.push({ id, kind: name === 'filter' ? 'filter' : (name === 'mask' || name === 'mask-image') ? 'mask' : name === 'clip-path' ? 'clip' : name.startsWith('marker-') ? 'marker' : 'paint', required: !fallback });
      return `url("#${encodeURIComponent(id)}")${fallback ? ` ${fallback}` : ''}`;
    }
    return value;
  };
  for (let index = 0; index < originals.length; index++) {
    const original = originals[index]!; const element = copies[index]!;
    if (original.namespaceURI !== svgNamespace || !allowedElements.has(original.localName)) throw new Error(`Unsupported marker element: ${original.localName}.`);
    if (declarativeUse && styled?.has(original)) throw new WorkflowDeclarativeUseUnsupportedError('SVG use definition is affected by a stylesheet.');
    if (declarativeUse && !declarativeUseElements.has(original.localName)) throw new WorkflowDeclarativeUseUnsupportedError('Unsupported declarative SVG use element.');
    // Font features may affect font-relative geometry (especially ch units).
    // This subset contains no text, and retains only font-independent geometry.
    if (declarativeUse && [...original.attributes].some(attribute => /(?:\d|\.)\s*(?:em|ex|ch|ic|cap|lh|rem|rlh)\b/i.test(attribute.value))) throw new WorkflowDeclarativeUseUnsupportedError('Unsupported font-relative SVG geometry.');
    const computed = !declarativeUse && original.isConnected ? original.ownerDocument.defaultView?.getComputedStyle(original) : undefined;
    for (const attribute of [...original.attributes]) {
      const isHref = attribute.localName === 'href' && (!attribute.namespaceURI || attribute.namespaceURI === 'http://www.w3.org/1999/xlink');
      if ((!isHref && attribute.namespaceURI) || (!isHref && !allowedAttributes.has(attribute.name))) throw new Error(`Unsupported marker attribute: ${attribute.name}.`);
      if (attribute.name === 'class') { element.removeAttribute('class'); continue; }
      if (isHref) {
        if (!['linearGradient', 'radialGradient', 'pattern', 'use', 'feImage'].includes(original.localName) || !attribute.value.startsWith('#')) throw new Error('Marker href must reference a local definition.');
        let id: string; try { id = decodeURIComponent(attribute.value.slice(1)); } catch { throw new TypeError('Invalid marker reference encoding.'); }
        if (!id || /[\u0000-\u001f\u007f]/.test(id)) throw new TypeError('Invalid marker reference ID.');
        dependencies.push({ id, kind: (original.localName === 'use' || original.localName === 'feImage') ? 'use' : original.localName === 'pattern' ? 'pattern' : 'gradient', required: true, ...(original.localName === 'use' ? { useElement: original } : {}) }); element.removeAttributeNS(attribute.namespaceURI, attribute.localName); element.setAttribute('href', `#${encodeURIComponent(id)}`); continue;
      }
      if (attribute.name === 'style') continue;
      const variable = /var\s*\(/i.test(attribute.value); if (declarativeUse && variable) throw new WorkflowDeclarativeUseUnsupportedError('Unsupported declarative SVG variable.');
      const value = variable && computed ? computed.getPropertyValue(attribute.name) : attribute.value;
      if (variable && !value) throw new Error(`Unresolved marker style: ${attribute.name}.`);
      element.setAttribute(attribute.name, safeValue(attribute.name, value));
    }
    const style = (original as SVGElement).style;
    if (original.hasAttribute('style')) {
      element.removeAttribute('style');
      for (const property of Array.from(style)) {
        const authored = style.getPropertyValue(property); if (declarativeUse && (property.startsWith('animation') || property.startsWith('transition'))) throw new WorkflowDeclarativeUseUnsupportedError('Unsupported animated declarative SVG use.'); const variable = /var\s*\(/i.test(authored); if (declarativeUse && variable) throw new WorkflowDeclarativeUseUnsupportedError('Unsupported declarative SVG variable.'); const value = variable && computed ? computed.getPropertyValue(property) : authored;
        if (variable && !value) throw new Error(`Unresolved marker style: ${property}.`);
        const resolved = safeValue(property, value); const priority = style.getPropertyPriority(property);
        if (allowedStyle.has(property) && !priority) element.setAttribute(property, resolved);
        else if (property.startsWith('animation') || property.startsWith('transition')) (element as SVGElement).style.setProperty(property, 'none');
        else (element as SVGElement).style.setProperty(property, resolved, priority);
      }
    }
    // A connected source may inherit Beehexa tokens or class styles from its host. Copy the
    // browser-resolved paint values rather than carrying external CSS or unresolved variables.
    if (computed) for (const property of [...allowedStyle, ...renderedVisibility]) {
      const value = computed.getPropertyValue(property); if (!value) continue;
      const parent = original.parentElement;
      const inherited = inheritedStyle.has(property) && original !== definition && !original.hasAttribute(property) && !style.getPropertyValue(property) && !original.hasAttribute('class') && parent && original.ownerDocument.defaultView?.getComputedStyle(parent).getPropertyValue(property) === value;
      if (inherited) continue;
      const resolved = safeValue(property, value); element.setAttribute(property, resolved);
      // A retained inline declaration outranks the attribute, so it must carry the computed value too.
      const cloneStyle = (element as SVGElement).style; if (cloneStyle.getPropertyValue(property)) cloneStyle.setProperty(property, resolved, cloneStyle.getPropertyPriority(property));
    }
    if (computed) for (const property of ['background-image']) {
      const value = computed.getPropertyValue(property); if (value && value !== 'none') throw new Error(`Unsupported marker style: ${property}.`);
    }
  }
  return { clone, dependencies };
}

/** A use instance can provide inherited paint absent from its definition. */
export function assertWorkflowUsePaintCompatible(use: Element, definition: Element): void {
  const view = use.ownerDocument.defaultView;
  if (!view || use.ownerDocument !== definition.ownerDocument) throw new Error('Cannot safely preserve inherited SVG use styling.');
  const useStyle = view.getComputedStyle(use); const targetStyle = view.getComputedStyle(definition);
  for (const property of inheritedStyle) if (useStyle.getPropertyValue(property) !== targetStyle.getPropertyValue(property)) throw new Error('Cannot safely preserve inherited SVG use styling.');
}

/** Copy supported host marker and local SVG dependencies into a detached export, atomically. */
export function cloneWorkflowMarkerDefinitions(source: ParentNode, targetDefs: SVGDefsElement, ids: readonly string[]): void {
  cloneDefinitions(source, targetDefs, ids, 'marker');
}

/** Copy local symbol/use definitions through the same checked dependency graph. */
export function cloneWorkflowUseDefinitions(source: ParentNode, targetDefs: SVGDefsElement, ids: readonly string[], options: { declarative?: boolean; styled?: ReadonlySet<Element> } = {}): void {
  cloneDefinitions(source, targetDefs, ids, 'use', options.declarative ?? false, options.styled);
}

/** Copy SVG paint and marker roots through the same checked dependency graph. */
export function cloneWorkflowSvgDefinitions(source: ParentNode, targetDefs: SVGDefsElement, roots: readonly { id: string; kind: WorkflowSvgDependencyKind; required: boolean }[]): void {
  cloneDefinitions(source, targetDefs, roots.map(root => root.id), 'references', false, undefined, roots);
}

function cloneDefinitions(source: ParentNode, targetDefs: SVGDefsElement, ids: readonly string[], rootKind: 'marker' | 'use' | 'references', declarativeUse = false, styled?: ReadonlySet<Element>, roots?: readonly { id: string; kind: WorkflowSvgDependencyKind; required: boolean }[]): void {
  if (targetDefs.namespaceURI !== svgNamespace || targetDefs.localName !== 'defs' || targetDefs.isConnected) throw new TypeError('Target defs must be detached SVG.');
  const root = targetDefs.getRootNode() as ParentNode;
  const sourceIds = new Map<string, Element[]>();
  const sourceRoot = (source as Node).nodeType === 1 ? source as Element : undefined;
  const sourceElements = [...(sourceRoot?.hasAttribute('id') ? [sourceRoot] : []), ...source.querySelectorAll('[id]')];
  for (const element of sourceElements) { const group = sourceIds.get(element.id) ?? []; group.push(element); sourceIds.set(element.id, group); }
  const targetIds = new Map<string, Element[]>();
  for (const element of root.querySelectorAll('[id]')) { const group = targetIds.get(element.id) ?? []; group.push(element); targetIds.set(element.id, group); }
  const additions: Element[] = []; const replacements: { original: Element; clone: Element }[] = []; const pendingIds = new Map<string, Element>(); const visited = new Set<string>();
  const queue = roots ? roots.map(({ id, required }) => ({ id, required })) : [...new Set(ids)].map(id => ({ id, required: true })); const initial = new Set(ids); const dependencies = new Map<string, string[]>(); const missingOptional = new Set<string>();
  const kinds = new Map<string, string>(); const constraints = new Map<string, Set<DependencyKind>>();
  for (const root of roots ?? []) { const set = constraints.get(root.id) ?? new Set<DependencyKind>(); set.add(root.kind); constraints.set(root.id, set); }
  const allowedDependency = (kind: DependencyKind, tag: string) => {
    if (kind === 'paint') return ['linearGradient', 'radialGradient', 'pattern'].includes(tag);
    if (kind === 'gradient') return ['linearGradient', 'radialGradient'].includes(tag);
    if (kind === 'pattern') return tag === 'pattern';
    if (kind === 'filter') return tag === 'filter';
    if (kind === 'mask') return tag === 'mask';
    if (kind === 'clip') return tag === 'clipPath';
    if (kind === 'marker') return tag === 'marker';
    return ['g', 'path', 'polygon', 'polyline', 'circle', 'ellipse', 'line', 'rect', 'symbol', 'use'].includes(tag);
  };
  for (let i = 0; i < queue.length; i++) {
    const { id, required } = queue[i]!; if (visited.has(id)) { if (required && missingOptional.has(id)) throw new Error(`Missing marker definition: ${JSON.stringify(id)}.`); continue; } visited.add(id);
    if (typeof id !== 'string' || !id || /[\u0000-\u001f\u007f]/.test(id)) throw new TypeError('Invalid marker ID.');
    const existing = targetIds.get(id) ?? [];
    if (existing.length > 1 || (existing.length && pendingIds.has(id))) throw new Error(`Marker ID collision: ${JSON.stringify(id)}.`);
    const pending = pendingIds.get(id); const sources = sourceIds.get(id) ?? [];
    if (sources.length > 1 && !pending) throw new Error(`Ambiguous marker definition: ${JSON.stringify(id)}.`);
    const candidates = pending ? [pending] : sources.length ? sources : existing;
    if (!candidates.length && !required) { missingOptional.add(id); continue; }
    if (candidates.length !== 1) throw new Error(candidates.length ? `Ambiguous marker definition: ${JSON.stringify(id)}.` : `Missing marker definition: ${JSON.stringify(id)}.`);
    const definition = candidates[0]!;
    if (existing.length && existing[0]!.localName !== definition.localName) throw new Error(`Marker ID collision: ${JSON.stringify(id)}.`);
    if (initial.has(id) && rootKind !== 'references' && (rootKind === 'marker' ? definition.localName !== 'marker' : !allowedDependency('use', definition.localName))) throw new Error(`Unsupported SVG definition: ${JSON.stringify(id)}.`);
    const result = safeDefinitionClone(definition, declarativeUse, styled); kinds.set(id, definition.localName); dependencies.set(id, result.dependencies.map(item => item.id));
    for (const dependency of result.dependencies) { if (!declarativeUse && dependency.useElement) { const targets = sourceIds.get(dependency.id) ?? []; if (targets.length !== 1) throw new Error(`Missing or ambiguous SVG use definition: ${JSON.stringify(dependency.id)}.`); assertWorkflowUsePaintCompatible(dependency.useElement, targets[0]!); } const set = constraints.get(dependency.id) ?? new Set<DependencyKind>(); set.add(dependency.kind); constraints.set(dependency.id, set); queue.push({ id: dependency.id, required: dependency.required }); }
    if (existing.length && rootKind !== 'references') replacements.push({ original: existing[0]!, clone: result.clone });
    if (!existing.length && !pending) {
      for (const child of [result.clone, ...result.clone.querySelectorAll('[id]')]) {
        const nestedId = child.getAttribute('id'); if (!nestedId) continue;
        if (pendingIds.has(nestedId) || targetIds.has(nestedId) || (sourceIds.get(nestedId)?.length ?? 0) > 1) throw new Error(`Marker ID collision: ${JSON.stringify(nestedId)}.`);
        pendingIds.set(nestedId, child);
      }
      additions.push(result.clone);
    }
  }
  for (const [id, requirements] of constraints) for (const kind of requirements) if (!missingOptional.has(id) && !allowedDependency(kind, kinds.get(id) ?? '')) throw new Error(`Unsupported marker dependency: ${JSON.stringify(id)}.`);
  const completed = new Set<string>();
  for (const start of visited) {
    if (completed.has(start)) continue;
    const active = new Set<string>(); const stack: { id: string; exit: boolean }[] = [{ id: start, exit: false }];
    while (stack.length) {
      const entry = stack.pop()!;
      if (entry.exit) { active.delete(entry.id); completed.add(entry.id); continue; }
      if (completed.has(entry.id)) continue;
      if (active.has(entry.id)) throw new Error(`Cyclic marker dependency: ${JSON.stringify(entry.id)}.`);
      active.add(entry.id); stack.push({ id: entry.id, exit: true });
      for (const child of dependencies.get(entry.id) ?? []) stack.push({ id: child, exit: false });
    }
  }
  const replaced = new Set(replacements.map(item => item.original));
  for (const item of replacements) { let ancestor = item.original.parentElement; let covered = false; while (ancestor) { if (replaced.has(ancestor)) { covered = true; break; } ancestor = ancestor.parentElement; } if (!covered) item.original.replaceWith(item.clone); }
  for (const element of additions) targetDefs.append(element);
}
