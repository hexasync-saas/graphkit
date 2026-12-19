import { vi } from 'vitest';

type Overrides = Readonly<Record<string, string>>;
type ComputedStyleGetter = (element: Element, pseudo?: string | null) => CSSStyleDeclaration;
export type BrowserComputedStyleOptions = { presentationAttributes?: boolean };
const camel = (name: string) => name.startsWith('--') ? name : name.replace(/-([a-z])/g, (_, letter: string) => letter.toUpperCase());
const svgNamespace = 'http://www.w3.org/2000/svg';
const presentationPaint = ['fill', 'stroke', 'stop-color', 'clip-path', 'mask', 'filter', 'marker-start', 'marker-mid', 'marker-end'];

/** Values jsdom computes differently from browsers. */
function jsdomCorrections(element: Element, style: CSSStyleDeclaration, options: BrowserComputedStyleOptions): Record<string, string> {
  const result: Record<string, string> = {};
  // jsdom serializes a box-shadow of none with a colour, such as "currentcolor none" or "rgba(0, 0, 0, 0) none";
  // browsers report "none".
  if (/^(?:currentcolor|transparent|rgba?\([^()]*\)|#[\da-f]+|[a-z]+)\s+none$/i.test(style.getPropertyValue('box-shadow'))) result['box-shadow'] = 'none';
  // jsdom ignores SVG presentation attributes such as fill="url(#paint)". Report the attribute in its specified form
  // when no inline declaration sets the property. Use this only where no stylesheet rule sets the same property.
  if (options.presentationAttributes && element.namespaceURI === svgNamespace) {
    const inline = (element as SVGElement).style;
    for (const name of presentationPaint) {
      const attribute = element.getAttribute(name); if (attribute === null || inline?.getPropertyValue(name)) continue;
      const probe = element.ownerDocument.createElement('span').style; probe.setProperty(name, attribute);
      const value = probe.getPropertyValue(name); if (value) result[name] = value;
    }
  }
  return result;
}

/**
 * Wraps a getComputedStyle function so it reports what a browser reports where jsdom differs: a box-shadow of none,
 * optionally SVG presentation attributes, and the listed per-element values. Every other value comes from the
 * declaration `original` returns. A spec may still replace a member of the returned declaration.
 */
export function browserComputedStyleOf(original: ComputedStyleGetter, overrides: ReadonlyMap<Element, Overrides> = new Map(), options: BrowserComputedStyleOptions = {}): ComputedStyleGetter {
  return (element, pseudo) => {
    const style = original(element, pseudo);
    const values: Overrides = { ...jsdomCorrections(element, style, pseudo ? {} : options), ...(pseudo ? undefined : overrides.get(element)) };
    if (!Object.keys(values).length) return style;
    const properties = new Map(Object.entries(values).map(([name, value]) => [camel(name), value]));
    const assigned = new Map<PropertyKey, unknown>(); const read = style.getPropertyValue.bind(style);
    return new Proxy(style, {
      set(_target, key, value) { assigned.set(key, value); return true; },
      get(target, key) {
        if (assigned.has(key)) return assigned.get(key);
        if (key === 'getPropertyValue') return (name: string) => Object.hasOwn(values, name) ? values[name]! : read(name);
        if (typeof key === 'string' && properties.has(key)) return properties.get(key);
        const value: unknown = Reflect.get(target, key, target);
        return typeof value === 'function' ? value.bind(target) : value;
      },
    });
  };
}

/** Installs browserComputedStyleOf on a window's getComputedStyle. */
export function browserComputedStyle(overrides: ReadonlyMap<Element, Overrides> = new Map(), view: Window & typeof globalThis = window, options: BrowserComputedStyleOptions = {}) {
  const wrapped = browserComputedStyleOf(view.getComputedStyle.bind(view), overrides, options);
  return vi.spyOn(view, 'getComputedStyle').mockImplementation((element, pseudo) => wrapped(element, pseudo));
}

/** Applies browserComputedStyle to each iframe document the code under test opens, such as a measurement sandbox. */
export function browserComputedStyleInFrames(view: Window & typeof globalThis = window, options: BrowserComputedStyleOptions = {}) {
  const read = Object.getOwnPropertyDescriptor(view.HTMLIFrameElement.prototype, 'contentDocument')!.get!;
  const corrected = new WeakSet<Window>();
  return vi.spyOn(view.HTMLIFrameElement.prototype, 'contentDocument', 'get').mockImplementation(function (this: HTMLIFrameElement) {
    const document = read.call(this) as Document | null; const frame = document?.defaultView;
    if (frame && !corrected.has(frame)) { corrected.add(frame); browserComputedStyle(new Map(), frame as Window & typeof globalThis, options); }
    return document;
  });
}
