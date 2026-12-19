import { vi } from 'vitest';

const cssString = (text: string) => `"${text.replace(/["\\]/g, '\\$&')}"`;

/**
 * jsdom ignores SVG presentation attributes in getComputedStyle: a path with stroke-width="20" reports the initial
 * 1px and a path with a d attribute reports d: none. A browser maps the attributes into the cascade below author CSS,
 * so it reports 20px and path("…") unless the element's own style sets the property. This spy reports the browser
 * values for elements whose stroke-width or d comes only from the attribute; every other value comes from jsdom's
 * live declaration.
 */
export function mapSvgPresentationAttributes(view: Window & typeof globalThis) {
  const original = view.getComputedStyle.bind(view);
  return vi.spyOn(view, 'getComputedStyle').mockImplementation((element, pseudo) => {
    const style = original(element, pseudo); if (pseudo) return style;
    const own = (element as SVGElement).style; const values = new Map<string, string>();
    const width = element.getAttribute('stroke-width')?.trim();
    if (width !== undefined && !own?.getPropertyValue('stroke-width')) values.set('stroke-width', /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(width) ? `${width}px` : width);
    const data = element.localName === 'path' ? element.getAttribute('d') : null;
    if (data !== null && !own?.getPropertyValue('d')) values.set('d', data.trim() ? `path(${cssString(data)})` : 'none');
    if (!values.size) return style;
    return new Proxy(style, {
      get(target, key) {
        if (key === 'strokeWidth' && values.has('stroke-width')) return values.get('stroke-width');
        if (key === 'd' && values.has('d')) return values.get('d');
        if (key === 'getPropertyValue') return (name: string) => values.get(name) ?? target.getPropertyValue(name);
        const result: unknown = Reflect.get(target, key, target);
        return typeof result === 'function' ? result.bind(target) : result;
      },
    });
  });
}
