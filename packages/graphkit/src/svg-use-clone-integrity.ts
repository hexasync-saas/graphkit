import { parseWorkflowSvgPaintReference } from './edge-marker-export.js';

interface ManagedSvgUseResources {
  images: Map<Element, string | undefined>;
  backgrounds: Map<Element, string | undefined>;
  styles?: Map<Element, Map<string, string | undefined>>;
}
type Entry = { node: Node; name: string; text?: string; attributes?: Map<string, string> };

/** Verify retained SVG use references and definitions after asynchronous capture work. */
export function snapshotWorkflowSvgUseCloneIntegrity(clone: HTMLElement, resources: ManagedSvgUseResources): () => boolean {
  const initialImages = new Map<Element, [string | null, string | null]>(); const initialBackgrounds = new Map<Element, string>(); const initialStyles = new Map<Element, Map<string, string>>();
  const scratch = clone.ownerDocument.createElement('span').style;
  const snapshot = (initial: boolean) => {
    const elements = [clone, ...clone.querySelectorAll('*')]; const uses: Array<{ element: Element; href: string | null; xlink: string | null }> = [];
    const ids = new Map<string, Element[]>(); const paints: Array<{ element: Element; property: string; value: string }> = [];
    for (const element of elements) {
      if (element.id) { const entries = ids.get(element.id) ?? []; entries.push(element); ids.set(element.id, entries); }
      if (element.namespaceURI === 'http://www.w3.org/2000/svg' && ['use', 'linearGradient', 'radialGradient', 'pattern', 'feImage'].includes(element.localName) && (element.hasAttribute('href') || element.hasAttributeNS('http://www.w3.org/1999/xlink', 'href'))) uses.push({ element, href: element.getAttribute('href'), xlink: element.getAttributeNS('http://www.w3.org/1999/xlink', 'href') });
      if (element.namespaceURI === 'http://www.w3.org/2000/svg') for (const property of ['fill', 'stroke', 'filter', 'clip-path', 'mask', 'marker-start', 'marker-mid', 'marker-end']) {
        const value = (element as SVGElement).style?.getPropertyValue(property) || element.getAttribute(property) || '';
        if (parseWorkflowSvgPaintReference(property, value)) paints.push({ element, property, value });
      }
    }
    const targets = new Set<Element>(); const targetIds = new Map<string, Element>();
    for (const use of uses) {
      const reference = use.href ?? use.xlink; if (!reference) continue;
      if (!reference.startsWith('#')) throw new Error('Cannot capture an external SVG use reference.');
      let id: string; try { id = decodeURIComponent(reference.slice(1)); } catch { throw new Error('Invalid SVG use reference.'); }
      const entries = ids.get(id) ?? []; if (!id || entries.length !== 1) throw new Error(`Missing or ambiguous SVG use definition: ${JSON.stringify(id)}.`);
      targets.add(entries[0]!); targetIds.set(id, entries[0]!);
    }
    for (const paint of paints) {
      const reference = parseWorkflowSvgPaintReference(paint.property, paint.value)!; const entries = ids.get(reference.id) ?? [];
      if (entries.length > 1 || (!entries.length && reference.required)) throw new Error(`Missing or ambiguous SVG paint definition: ${JSON.stringify(reference.id)}.`);
      if (entries.length) { targets.add(entries[0]!); targetIds.set(reference.id, entries[0]!); }
    }
    const covered = new WeakMap<Element, boolean>(); const roots: Array<{ element: Element; parent: Element | null; entries: Entry[] }> = [];
    for (const element of elements) {
      const ancestorCovered = element !== clone && !!element.parentElement && !!covered.get(element.parentElement);
      const selected = targets.has(element);
      if (selected && !ancestorCovered) {
        const entries: Entry[] = []; const work: Node[] = [element];
        while (work.length) {
          const node = work.pop()!; const entry: Entry = { node, name: node.nodeName };
          if (node.nodeType === 1) {
            const item = node as Element; const attributes = new Map<string, string>();
            if (resources.images.has(item)) {
              const href = item.getAttribute('href'); const xlink = item.getAttributeNS('http://www.w3.org/1999/xlink', 'href');
              if (initial) initialImages.set(item, [href, xlink]);
              else { const expected = resources.images.get(item); const first = initialImages.get(item); if (expected === undefined ? !first || href !== first[0] || xlink !== first[1] : href !== expected || xlink !== null) throw new Error('SVG use image changed during scene capture.'); }
            }
            if (resources.backgrounds.has(item)) {
              const value = (item as HTMLElement | SVGElement).style.getPropertyValue('background-image');
              if (initial) initialBackgrounds.set(item, value);
              else { const expected = resources.backgrounds.get(item); if (value !== (expected ?? initialBackgrounds.get(item))) throw new Error('SVG use background changed during scene capture.'); }
            }
            const managedStyles = resources.styles?.get(item);
            if (managedStyles) {
              const values = new Map<string, string>();
              for (const [name, expected] of managedStyles) {
                const value = (item as HTMLElement | SVGElement).style.getPropertyValue(name); values.set(name, value);
                if (!initial && value !== (expected ?? initialStyles.get(item)?.get(name))) throw new Error('SVG use style resource changed during scene capture.');
              }
              if (initial) initialStyles.set(item, values);
            }
            for (const attribute of item.attributes) {
              if (resources.images.has(item) && attribute.localName === 'href' && (!attribute.namespaceURI || attribute.namespaceURI === 'http://www.w3.org/1999/xlink')) continue;
              let value = attribute.value;
              if ((resources.backgrounds.has(item) || managedStyles) && attribute.name === 'style') { scratch.cssText = value; if (resources.backgrounds.has(item)) scratch.removeProperty('background-image'); if (managedStyles) for (const name of managedStyles.keys()) scratch.removeProperty(name); value = scratch.cssText; if (!value) continue; }
              attributes.set(JSON.stringify([attribute.namespaceURI, attribute.name]), value);
            }
            entry.attributes = attributes;
          } else if (node.nodeType === 3 || node.nodeType === 8 || node.nodeType === 4) entry.text = node.nodeValue ?? '';
          entries.push(entry); for (let index = node.childNodes.length - 1; index >= 0; index--) work.push(node.childNodes[index]!);
        }
        roots.push({ element, parent: element.parentElement, entries });
      }
      covered.set(element, ancestorCovered || selected);
    }
    return { uses, paints, targetIds, roots };
  };
  const before = snapshot(true);
  return () => {
    const after = snapshot(false);
    if (before.uses.length !== after.uses.length || before.uses.some((entry, index) => { const current = after.uses[index]!; return entry.element !== current.element || entry.href !== current.href || entry.xlink !== current.xlink; })) return false;
    if (before.paints.length !== after.paints.length || before.paints.some((entry, index) => { const current = after.paints[index]!; return entry.element !== current.element || entry.property !== current.property || entry.value !== current.value; })) return false;
    if (before.targetIds.size !== after.targetIds.size || [...before.targetIds].some(([id, element]) => after.targetIds.get(id) !== element)) return false;
    return before.roots.length === after.roots.length && before.roots.every((entry, index) => {
      const current = after.roots[index]!; if (entry.element !== current.element || entry.parent !== current.parent || entry.entries.length !== current.entries.length) return false;
      return entry.entries.every((node, at) => { const other = current.entries[at]!; if (node.node !== other.node || node.name !== other.name || node.text !== other.text || node.attributes?.size !== other.attributes?.size) return false; return !node.attributes || [...node.attributes].every(([key, value]) => other.attributes?.get(key) === value); });
    });
  };
}
