// @vitest-environment jsdom
import { expect, it, vi } from 'vitest';
import { cloneWorkflowMarkerDefinitions, cloneWorkflowUseDefinitions, parseWorkflowMarkerReference } from '../edge-marker-export.js';
import { resolveWorkflowMarker } from '../edge-marker.js';
import { browserComputedStyle } from './computed-style-overrides.js';
const ns = 'http://www.w3.org/2000/svg';
function fixture() {
  const source = document.createElementNS(ns, 'svg'); const original = document.createElementNS(ns, 'marker'); original.id = 'space #"%漢';
  const path = document.createElementNS(ns, 'path'); path.setAttribute('d', 'M0 0L10 5L0 10Z'); path.setAttribute('style', 'fill: red; stroke: blue; stroke-width: 2'); original.append(path); source.append(original); document.body.append(source);
  const svg = document.createElementNS(ns, 'svg'); const defs = document.createElementNS(ns, 'defs'); svg.append(defs);
  return { source, original, svg, defs };
}
it('parses quoted/unquoted local and percent-encoded marker references', () => {
  const marker = resolveWorkflowMarker('space #"%漢'); if (marker.kind !== 'reference') throw new Error('Expected reference');
  expect(parseWorkflowMarkerReference(marker.cssUrl)).toBe(marker.id); expect(parseWorkflowMarkerReference("url('#plain')")).toBe('plain'); expect(parseWorkflowMarkerReference('url(#plain)')).toBe('plain');
  expect(parseWorkflowMarkerReference('none')).toBeUndefined();
  for (const input of ['url(https://example.com/a#b)', 'url("#bad%zz")', 'url(#a) red', 'url(#a\\ b)']) expect(() => parseWorkflowMarkerReference(input)).toThrow(TypeError);
});
it('copies static marker defs into a detached clone without touching live DOM or using style attributes', () => {
  const { source, original, defs } = fixture(); cloneWorkflowMarkerDefinitions(source, defs, [original.id, original.id]);
  expect(defs.querySelectorAll('marker')).toHaveLength(1); expect(original.querySelector('path')!.hasAttribute('style')).toBe(true);
  const clone = defs.querySelector('path')!; expect(clone.hasAttribute('style')).toBe(false); expect(clone.getAttribute('fill')).toBe('rgb(255, 0, 0)'); expect(clone.getAttribute('stroke-width')).toBe('2');
  expect(original.parentNode).toBe(source); source.remove();
});
it('rejects missing, duplicate, unsafe and external definitions atomically', () => {
  const { source, original, defs } = fixture(); expect(() => cloneWorkflowMarkerDefinitions(source, defs, [original.id, 'missing'])).toThrow(/Missing/); expect(defs.children).toHaveLength(0);
  const copy = original.cloneNode(true); source.append(copy); expect(() => cloneWorkflowMarkerDefinitions(source, defs, [original.id])).toThrow(/Ambiguous/); source.removeChild(copy);
  original.querySelector('path')!.setAttribute('fill', 'url(https://example.test/x)'); expect(() => cloneWorkflowMarkerDefinitions(source, defs, [original.id])).toThrow(/local/); expect(defs.children).toHaveLength(0);
  original.querySelector('path')!.removeAttribute('fill'); original.append(document.createElementNS(ns, 'script')); expect(() => cloneWorkflowMarkerDefinitions(source, defs, [original.id])).toThrow(/Unsupported/); source.remove();
});
it('rejects connected target and reuses only safe, unambiguous existing definitions', () => {
  const { source, original, svg, defs } = fixture(); document.body.append(svg); expect(() => cloneWorkflowMarkerDefinitions(source, defs, [original.id])).toThrow(/detached/); svg.remove();
  cloneWorkflowMarkerDefinitions(source, defs, [original.id]); cloneWorkflowMarkerDefinitions(source, defs, [original.id]); expect(defs.children).toHaveLength(1);
  defs.append(original.cloneNode(true)); expect(() => cloneWorkflowMarkerDefinitions(source, defs, [original.id])).toThrow(/collision/); source.remove();
});
it('copies local gradient dependency chains and rejects missing or cyclic references', () => {
  const { source, original, defs } = fixture(); const path = original.querySelector('path')!; path.removeAttribute('style'); path.setAttribute('fill', 'url("#gradient")');
  const gradient = document.createElementNS(ns, 'linearGradient'); gradient.id = 'gradient'; gradient.setAttribute('href', '#base'); const base = document.createElementNS(ns, 'linearGradient'); base.id = 'base';
  const stop = document.createElementNS(ns, 'stop'); stop.setAttribute('offset', '0'); stop.setAttribute('stop-color', 'red'); base.append(stop); source.append(gradient, base);
  cloneWorkflowMarkerDefinitions(source, defs, [original.id]); expect([...defs.children].map(element => element.id)).toEqual([original.id, 'gradient', 'base']);
  defs.replaceChildren(); base.setAttribute('href', '#gradient'); expect(() => cloneWorkflowMarkerDefinitions(source, defs, [original.id])).toThrow(/Cyclic/); expect(defs.children).toHaveLength(0);
  base.setAttribute('href', '#missing'); expect(() => cloneWorkflowMarkerDefinitions(source, defs, [original.id])).toThrow(/Missing/); expect(defs.children).toHaveLength(0); source.remove();
});
it('copies use, nested IDs, pattern, mask, clip and filter dependencies with paint fallbacks', () => {
  const { source, original, defs } = fixture(); original.replaceChildren();
  const shape = document.createElementNS(ns, 'path'); shape.id = 'nested shape'; shape.setAttribute('d', 'M0 0L10 5L0 10Z'); shape.setAttribute('fill', 'url("#pattern") red'); original.append(shape);
  const use = document.createElementNS(ns, 'use'); use.setAttribute('href', '#nested%20shape'); use.setAttribute('filter', 'url(#filter)'); use.setAttribute('mask', 'url(#mask)'); use.setAttribute('clip-path', 'url(#clip)');
  // The use instance supplies inherited paint; it matches the definition so the copied shape keeps its own paint.
  use.setAttribute('fill', 'url("#pattern") red'); original.append(use);
  const pattern = document.createElementNS(ns, 'pattern'); pattern.id = 'pattern'; pattern.setAttribute('width','10'); pattern.setAttribute('height','10'); const tile = document.createElementNS(ns,'rect'); tile.setAttribute('width','10'); tile.setAttribute('height','10'); tile.setAttribute('fill','red'); pattern.append(tile);
  const filter = document.createElementNS(ns, 'filter'); filter.id = 'filter'; const blur = document.createElementNS(ns, 'feGaussianBlur'); blur.setAttribute('stdDeviation', '1'); filter.append(blur);
  const mask = document.createElementNS(ns, 'mask'); mask.id = 'mask'; const rect = document.createElementNS(ns, 'rect'); rect.setAttribute('fill', 'white'); mask.append(rect);
  const clip = document.createElementNS(ns, 'clipPath'); clip.id = 'clip'; const circle = document.createElementNS(ns, 'circle'); circle.setAttribute('r', '5'); clip.append(circle);
  source.append(pattern, filter, mask, clip);
  // A browser computes the presentation attribute as the paint server with a resolved fallback colour.
  const paint = { fill: 'url("#pattern") rgb(255, 0, 0)' }; const computed = browserComputedStyle(new Map<Element, typeof paint>([[shape, paint], [use, paint]]));
  try { cloneWorkflowMarkerDefinitions(source, defs, [original.id]); } finally { computed.mockRestore(); }
  expect([...defs.querySelectorAll('[id]')].map(element => element.id).sort()).toEqual([original.id, 'nested shape', 'pattern', 'filter', 'mask', 'clip'].sort());
  expect(defs.querySelector('path')?.getAttribute('fill')).toBe('url("#pattern") rgb(255, 0, 0)'); expect(defs.querySelector('use')?.getAttribute('href')).toBe('#nested%20shape'); expect(defs.querySelector('use')?.getAttribute('fill')).toBe('url("#pattern") rgb(255, 0, 0)');
  expect(original.querySelector('use')?.getAttribute('filter')).toBe('url(#filter)'); source.remove();
});
it('rejects external hrefs, unsupported active SVG, and nested ID collisions without modifying target', () => {
  const { source, original, defs } = fixture(); const use = document.createElementNS(ns, 'use'); use.setAttribute('href', 'https://example.test/a.svg#x'); original.append(use);
  expect(() => cloneWorkflowMarkerDefinitions(source, defs, [original.id])).toThrow(/local/); expect(defs.children).toHaveLength(0);
  use.remove(); const shape = document.createElementNS(ns, 'path'); shape.id = 'duplicate'; original.append(shape); const duplicate = document.createElementNS(ns, 'path'); duplicate.id = 'duplicate'; source.append(duplicate);
  expect(() => cloneWorkflowMarkerDefinitions(source, defs, [original.id])).toThrow(/collision/); expect(defs.children).toHaveLength(0); source.remove();
});
it('preserves a paint fallback when its local resource is absent, but fails if another reference requires it', () => {
  const { source, original, defs } = fixture(); const path = original.querySelector('path')!; path.removeAttribute('style'); path.setAttribute('fill', 'url(#missing) red');
  const computed = browserComputedStyle(new Map([[path, { fill: 'url("#missing") rgb(255, 0, 0)' }]]));
  try { cloneWorkflowMarkerDefinitions(source, defs, [original.id]); } finally { computed.mockRestore(); }
  expect(defs.querySelector('path')?.getAttribute('fill')).toBe('url("#missing") rgb(255, 0, 0)');
  defs.replaceChildren(); const use = document.createElementNS(ns, 'use'); use.setAttribute('href', '#missing'); original.append(use);
  expect(() => cloneWorkflowMarkerDefinitions(source, defs, [original.id])).toThrow(/Missing/); expect(defs.children).toHaveLength(0); source.remove();
});
it('supports a marker supplied as the source root itself', () => {
  const { source, original, defs } = fixture(); cloneWorkflowMarkerDefinitions(original, defs, [original.id]);
  expect(defs.querySelector('marker')?.id).toBe(original.id); source.remove();
});
it('accepts safe extra inline computed properties on an existing detached marker and rejects external resources', () => {
  const { source, original, defs } = fixture(); const existing = original.cloneNode(true) as SVGMarkerElement; existing.querySelector('path')!.setAttribute('style', 'fill:red; display:inline; pointer-events:none; font-size:16px; animation-name:none'); defs.append(existing);
  expect(() => cloneWorkflowMarkerDefinitions(document.createDocumentFragment(), defs, [original.id])).not.toThrow(); expect(defs.querySelector('path')!.getAttribute('style')).toContain('display');
  defs.querySelector('path')!.setAttribute('style', 'fill:red; background-image:url(https://example.test/x.png)');
  expect(() => cloneWorkflowMarkerDefinitions(document.createDocumentFragment(), defs, [original.id])).toThrow(/Unsupported marker reference/); source.remove();
});
it('copies additional static filter primitives and local feImage references but rejects remote images', () => {
  const { source, original, defs } = fixture(); const path = original.querySelector('path')!; path.setAttribute('filter', 'url(#filter)');
  const filter = document.createElementNS(ns, 'filter'); filter.id = 'filter';
  const turbulence = document.createElementNS(ns, 'feTurbulence'); turbulence.setAttribute('baseFrequency', '0.02'); turbulence.setAttribute('numOctaves', '2');
  const convolve = document.createElementNS(ns, 'feConvolveMatrix'); convolve.setAttribute('order', '1'); convolve.setAttribute('kernelMatrix', '1');
  const image = document.createElementNS(ns, 'feImage'); image.setAttribute('href', '#tile'); filter.append(turbulence, convolve, image);
  const tile = document.createElementNS(ns, 'rect'); tile.id = 'tile'; tile.setAttribute('fill', 'red'); source.append(filter, tile);
  cloneWorkflowMarkerDefinitions(source, defs, [original.id]); expect(defs.querySelector('feTurbulence')?.getAttribute('numOctaves')).toBe('2'); expect(defs.querySelector('feImage')?.getAttribute('href')).toBe('#tile');
  defs.replaceChildren(); image.setAttribute('href', 'https://example.test/image.png'); expect(() => cloneWorkflowMarkerDefinitions(source, defs, [original.id])).toThrow(/local/); expect(defs.children).toHaveLength(0); source.remove();
});


it('copies a use symbol and its local dependencies while rejecting cycles and collisions', () => {
  const source = document.createElementNS(ns, 'svg'); source.innerHTML = '<defs><symbol id="icon" viewBox="0 0 20 20"><use href="#shape"/></symbol><g id="shape"><rect width="20" height="20" fill="red"/></g></defs>'; document.body.append(source);
  const svg = document.createElementNS(ns, 'svg'); const defs = document.createElementNS(ns, 'defs'); svg.append(defs);
  try {
    const computed = browserComputedStyle(new Map([[source.querySelector('#shape rect')!, { fill: 'rgb(255, 0, 0)' }]]));
    try { cloneWorkflowUseDefinitions(document, defs, ['icon']); } finally { computed.mockRestore(); }
    expect(defs.querySelector('symbol')?.getAttribute('viewBox')).toBe('0 0 20 20'); expect(defs.querySelector('#shape rect')?.getAttribute('fill')).toBe('rgb(255, 0, 0)');
    defs.replaceChildren(); source.querySelector('#shape')!.innerHTML = '<use href="#icon"/>'; expect(() => cloneWorkflowUseDefinitions(document, defs, ['icon'])).toThrow(/cyclic/i);
    source.querySelector('#shape')!.innerHTML = '<rect fill="red"/>'; const collision = document.createElementNS(ns, 'rect'); collision.id = 'shape'; svg.append(collision); expect(() => cloneWorkflowUseDefinitions(document, defs, ['icon'])).toThrow(/collision/i);
  } finally { source.remove(); }
});

it('rejects font-relative geometry in declarative SVG use definitions', () => {
  const source = document.createElementNS(ns, 'svg'); source.innerHTML = '<defs><g id="font-relative"><rect width="1ch" height="40"/></g></defs>'; document.body.append(source);
  const svg = document.createElementNS(ns, 'svg'); const defs = document.createElementNS(ns, 'defs'); svg.append(defs);
  try { expect(() => cloneWorkflowUseDefinitions(document, defs, ['font-relative'], { declarative: true })).toThrow(/font-relative/); }
  finally { source.remove(); }
});

it('does not silently disable authored animations in declarative SVG uses', () => {
  const source = document.createElementNS(ns, 'svg'); source.innerHTML = '<defs><g id="animated"><rect width="40" height="40" style="animation: pulse 2s infinite"/></g></defs>'; document.body.append(source);
  const svg = document.createElementNS(ns, 'svg'); const defs = document.createElementNS(ns, 'defs'); svg.append(defs);
  try { expect(() => cloneWorkflowUseDefinitions(document, defs, ['animated'], { declarative: true })).toThrow(/animated/i); } finally { source.remove(); }
});
it('keeps a stylesheet-hidden marker part hidden in the export', () => {
  const { source, original, defs } = fixture(); const sheet = document.createElement('style'); sheet.textContent = '.gk-hidden-part { display: none; } .gk-invisible-part { visibility: hidden; }'; document.head.append(sheet);
  const hidden = document.createElementNS(ns, 'path'); hidden.setAttribute('d', 'M0 0L5 5'); hidden.setAttribute('class', 'gk-hidden-part'); const invisible = document.createElementNS(ns, 'path'); invisible.setAttribute('d', 'M0 0L5 5'); invisible.setAttribute('class', 'gk-invisible-part'); original.append(hidden, invisible);
  cloneWorkflowMarkerDefinitions(source, defs, [original.id]); const [, hiddenClone, invisibleClone] = [...defs.querySelectorAll('path')];
  expect(hiddenClone!.hasAttribute('class')).toBe(false); expect(hiddenClone!.getAttribute('display')).toBe('none'); expect(invisibleClone!.getAttribute('visibility')).toBe('hidden');
  sheet.remove(); source.remove();
  // An important stylesheet rule outranks a conflicting inline declaration; the clone's retained inline style must not revive the part.
  const overridden = fixture(); const important = document.createElement('style'); important.textContent = '.gk-forced-hidden { display: none !important; } .gk-forced-invisible { visibility: hidden !important; }'; document.head.append(important);
  const forcedHidden = document.createElementNS(ns, 'path'); forcedHidden.setAttribute('d', 'M0 0L5 5'); forcedHidden.setAttribute('class', 'gk-forced-hidden'); forcedHidden.setAttribute('style', 'display: inline');
  const forcedInvisible = document.createElementNS(ns, 'path'); forcedInvisible.setAttribute('d', 'M0 0L5 5'); forcedInvisible.setAttribute('class', 'gk-forced-invisible'); forcedInvisible.setAttribute('style', 'visibility: visible');
  overridden.original.append(forcedHidden, forcedInvisible);
  // jsdom lets inline declarations beat `!important` rules, so supply the browser cascade result for the two parts.
  const view = window; const realComputed = view.getComputedStyle.bind(view); const forced = new Map<Element, [string, string]>([[forcedHidden, ['display', 'none']], [forcedInvisible, ['visibility', 'hidden']]]);
  const spy = vi.spyOn(view, 'getComputedStyle').mockImplementation((element, pseudo) => { const style = realComputed(element, pseudo); const entry = forced.get(element); if (!entry) return style; return new Proxy(style, { get: (target, key) => key === 'getPropertyValue' ? (property: string) => property === entry[0] ? entry[1] : target.getPropertyValue(property) : Reflect.get(target, key) }); });
  cloneWorkflowMarkerDefinitions(overridden.source, overridden.defs, [overridden.original.id]); const [, forcedHiddenClone, forcedInvisibleClone] = [...overridden.defs.querySelectorAll('path')];
  expect(forcedHiddenClone!.hasAttribute('class')).toBe(false); expect(forcedHiddenClone!.style.getPropertyValue('display') || forcedHiddenClone!.getAttribute('display')).toBe('none'); expect(forcedInvisibleClone!.style.getPropertyValue('visibility') || forcedInvisibleClone!.getAttribute('visibility')).toBe('hidden');
  spy.mockRestore(); important.remove(); overridden.source.remove();
});
it('rejects a marker use whose instance colour would not carry into an external currentColor shape', () => {
  const { source, original, defs } = fixture(); original.replaceChildren(); const shape = document.createElementNS(ns, 'path'); shape.id = 'arrow-shape'; shape.setAttribute('d', 'M0 0L10 5L0 10Z'); shape.setAttribute('fill', 'currentColor'); source.append(shape);
  const use = document.createElementNS(ns, 'use'); use.setAttribute('href', '#arrow-shape'); use.setAttribute('style', 'color: red'); original.append(use);
  expect(() => cloneWorkflowMarkerDefinitions(source, defs, [original.id])).toThrow(/inherited SVG use styling/); expect(defs.children).toHaveLength(0);
  source.remove();
});
