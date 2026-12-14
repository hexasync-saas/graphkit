import { PngCanvasCapacityError, type PngSceneFactory } from './export-png.js';
import { IDENTITY_MARKER_TRANSFORM, markerOutputStretch, type MarkerLinearTransform } from './marker-transform.js';

export interface DeferredSvgMarker { token: string; data: string; width: number; height: number; transform?: MarkerLinearTransform }

/** Normalize a UTF-8 SVG data URL without interpreting URL fragments as image content. */
export function normalizeSvgMarkerData(doc: Document, value: string): string {
  const base64 = /^data:image\/svg\+xml(?:;charset=utf-8)?;base64,([a-z0-9+/=]+)$/i.exec(value);
  if (base64) return `data:image/svg+xml;base64,${base64[1]}`;
  const encoded = /^data:image\/svg\+xml(?:;charset=utf-8)?,([^#]*)$/i.exec(value)?.[1];
  if (encoded === undefined) throw new Error('Cannot capture an unsupported SVG list marker data URL.');
  let bytes: Uint8Array;
  try { bytes = new TextEncoder().encode(decodeURIComponent(encoded)); }
  catch (error) { throw new Error('Cannot decode SVG list marker data URL.', { cause: error }); }
  const chunks: string[] = [];
  for (let offset = 0; offset < bytes.length; offset += 8192) chunks.push(String.fromCharCode(...bytes.subarray(offset, offset + 8192)));
  return `data:image/svg+xml;base64,${doc.defaultView!.btoa(chunks.join(''))}`;
}

function isStaticSvgTransform(value: string): boolean {
  return /^(?:\s*(?:matrix|translate|scale|rotate|skewX|skewY)\s*\([0-9eE+.,\s-]+\)\s*,?\s*)+$/i.test(value);
}

function isStaticSvgColor(value: string): boolean {
  return /^(?:rgba?|hsla?)\([0-9eE+.,%/\s-]+\)$/i.test(value);
}

function isStaticSvgStyle(value: string, paintReferences: Set<string>): boolean {
  const properties = new Set(['color', 'fill', 'fill-opacity', 'fill-rule', 'stroke', 'stroke-width', 'stroke-opacity', 'stroke-linecap', 'stroke-linejoin', 'stroke-miterlimit', 'stroke-dasharray', 'stroke-dashoffset', 'stop-color', 'stop-opacity', 'opacity', 'display', 'visibility', 'vector-effect', 'shape-rendering', 'transform']);
  for (const raw of value.split(';')) {
    const declaration = raw.trim(); if (!declaration) continue;
    const colon = declaration.indexOf(':'); if (colon < 1) return false;
    const name = declaration.slice(0, colon).trim().toLowerCase();
    const content = declaration.slice(colon + 1).trim().replace(/\s*!important\s*$/i, '');
    if (!properties.has(name) || !content) return false;
    const localPaint = (name === 'fill' || name === 'stroke') ? /^url\(#([a-zA-Z_][\w.-]*)\)$/.exec(content)?.[1] : undefined;
    if (localPaint) { paintReferences.add(localPaint); continue; }
    if (name === 'transform' ? !isStaticSvgTransform(content) : !/^[a-zA-Z0-9\s.,%+#-]+$/.test(content) && !isStaticSvgColor(content)) return false;
  }
  return true;
}

/** Limit SVG marker rendering to static, self-contained basic vector shapes. */
export function validateStaticMarkerSvg(doc: Document, data: string): { width: number; height: number } {
  const encoded = /^data:image\/svg\+xml;base64,([a-z0-9+/=]+)$/i.exec(data)?.[1];
  if (!encoded) throw new Error('Cannot capture an unsupported SVG list marker.');
  let xml: string;
  try { xml = new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(doc.defaultView!.atob(encoded), character => character.charCodeAt(0))); }
  catch (error) { throw new Error('Cannot decode SVG list marker data.', { cause: error }); }
  // A standard UTF-8 XML declaration does not add external or active content.
  const body = xml.replace(/^\uFEFF?<\?xml\s+version\s*=\s*(["'])1\.0\1(?:\s+encoding\s*=\s*(["'])utf-8\2)?(?:\s+standalone\s*=\s*(["'])(?:yes|no)\3)?\s*\?>/i, '');
  // Comments are inert. Exclude them from the directive check in one pass,
  // but parse the original body so malformed XML is still rejected.
  const outsideComments: string[] = []; let position = 0;
  for (;;) {
    const start = body.indexOf('<!--', position);
    if (start < 0) { outsideComments.push(body.slice(position)); break; }
    outsideComments.push(body.slice(position, start));
    const firstDoubleDash = body.indexOf('--', start + 4);
    if (firstDoubleDash < 0 || body[firstDoubleDash + 2] !== '>') throw new Error('Cannot capture an unsupported SVG list marker.');
    position = firstDoubleDash + 3;
  }
  const outside = outsideComments.join('');
  if (/<!|<\?|&(?!(?:amp|lt|gt|quot|apos|#\d+|#x[0-9a-f]+);)/i.test(outside)) throw new Error('Cannot capture an unsupported SVG list marker.');
  const parsed = new doc.defaultView!.DOMParser().parseFromString(body, 'image/svg+xml');
  const root = parsed.documentElement;
  if (root.localName !== 'svg' || root.namespaceURI !== 'http://www.w3.org/2000/svg' || parsed.querySelector('parsererror')) throw new Error('Cannot capture an unsupported SVG list marker.');
  const dimensions = ['width', 'height'].map(name => {
    const value = root.getAttribute(name);
    if (!value || !/^\d+(?:px)?$/i.test(value)) throw new Error('Cannot preserve SVG list marker intrinsic dimensions.');
    const number = Number.parseInt(value, 10);
    if (!Number.isSafeInteger(number) || number <= 0) throw new Error('Cannot preserve SVG list marker intrinsic dimensions.');
    return number;
  });
  const tags = new Set(['svg', 'g', 'path', 'rect', 'circle', 'ellipse', 'line', 'polyline', 'polygon', 'title', 'desc', 'defs', 'linearGradient', 'radialGradient', 'stop', 'use', 'symbol']);
  const attributes = new Set(['xmlns', 'viewBox', 'width', 'height', 'x', 'y', 'x1', 'x2', 'y1', 'y2', 'cx', 'cy', 'r', 'rx', 'ry', 'fx', 'fy', 'fr', 'd', 'points', 'fill', 'fill-opacity', 'fill-rule', 'stroke', 'stroke-width', 'stroke-opacity', 'stroke-linecap', 'stroke-linejoin', 'stroke-miterlimit', 'opacity', 'preserveAspectRatio', 'transform', 'style', 'gradientUnits', 'gradientTransform', 'spreadMethod', 'offset', 'stop-color', 'stop-opacity']);
  const paintReferences = new Set<string>(); const shapeReferences = new Map<Element, string>(); const gradientReferences = new Map<Element, string>(); const ids = new Map<string, Element>();
  const elements = [root, ...root.querySelectorAll('*')];
  for (const element of elements) {
    if (element.namespaceURI !== root.namespaceURI || !tags.has(element.localName)) throw new Error('Cannot capture an unsupported SVG list marker.');
    if ((element.localName === 'title' || element.localName === 'desc') && element.children.length) throw new Error('Cannot capture an unsupported SVG list marker.');
    if ((element.localName === 'linearGradient' || element.localName === 'radialGradient') && element.parentElement?.localName !== 'defs') throw new Error('Cannot capture an unsupported SVG list marker.');
    if (element.localName === 'stop' && !['linearGradient', 'radialGradient'].includes(element.parentElement?.localName ?? '')) throw new Error('Cannot capture an unsupported SVG list marker.');
    const id = element.getAttribute('id');
    if (id) { if (ids.has(id)) throw new Error('Cannot capture an SVG marker with duplicate IDs.'); ids.set(id, element); }
    const gradient = element.localName === 'linearGradient' || element.localName === 'radialGradient';
    if (element.localName === 'use' || gradient) {
      const href = element.getAttribute('href'); const xlink = element.getAttributeNS('http://www.w3.org/1999/xlink', 'href');
      if (href && xlink && href !== xlink) throw new Error('Cannot capture an ambiguous SVG list marker reference.');
      if (element.localName === 'use' || href !== null || xlink !== null) {
        const target = /^(?:#)([a-zA-Z_][\w.-]*)$/.exec(href ?? xlink ?? '')?.[1];
        if (!target || (element.localName === 'use' && element.children.length)) throw new Error('Cannot capture an unsupported SVG list marker reference.');
        (gradient ? gradientReferences : shapeReferences).set(element, target);
      }
    }
    for (const attribute of Array.from(element.attributes)) {
      if (attribute.name === 'xmlns' && attribute.value === root.namespaceURI) continue;
      if (attribute.name === 'xmlns:xlink' && attribute.value === 'http://www.w3.org/1999/xlink') continue;
      if ((element.localName === 'use' || gradient) && (attribute.name === 'href' || (attribute.localName === 'href' && attribute.namespaceURI === 'http://www.w3.org/1999/xlink'))) continue;
      if (['id', 'role', 'aria-label', 'aria-labelledby', 'aria-describedby', 'xml:lang'].includes(attribute.name) && !/[\u0000-\u001f\u007f]/.test(attribute.value)) continue;
      const localPaint = (attribute.name === 'fill' || attribute.name === 'stroke') ? /^url\(#([a-zA-Z_][\w.-]*)\)$/.exec(attribute.value)?.[1] : undefined;
      if (localPaint) { paintReferences.add(localPaint); continue; }
      const safeValue = attribute.name === 'transform' || attribute.name === 'gradientTransform' ? isStaticSvgTransform(attribute.value)
        : attribute.name === 'style' ? isStaticSvgStyle(attribute.value, paintReferences)
        : /^[a-zA-Z0-9\s.,%+#-]*$/.test(attribute.value)
          || (['color', 'fill', 'stroke', 'stop-color'].includes(attribute.name) && isStaticSvgColor(attribute.value));
      if (!attributes.has(attribute.name) || !safeValue) throw new Error('Cannot capture an unsupported SVG list marker.');
    }
  }
  for (const reference of paintReferences) {
    const target = ids.get(reference);
    if (!target || !['linearGradient', 'radialGradient'].includes(target.localName)) throw new Error('Cannot resolve SVG list marker gradient.');
  }
  for (const reference of shapeReferences.values()) {
    const target = ids.get(reference);
    if (!target || !['path', 'rect', 'circle', 'ellipse', 'line', 'polyline', 'polygon', 'g', 'symbol'].includes(target.localName)) throw new Error('Cannot resolve SVG list marker shape.');
  }
  for (const reference of gradientReferences.values()) {
    const target = ids.get(reference);
    if (!target || !['linearGradient', 'radialGradient'].includes(target.localName)) throw new Error('Cannot resolve SVG list marker gradient.');
  }
  // Check tree and use-reference edges together. Iterative DFS avoids recursion
  // limits and visits each element and reference at most once.
  const state = new WeakMap<Element, 1 | 2>();
  for (const element of elements) {
    if (state.get(element) === 2) continue;
    const stack: { element: Element; exit: boolean }[] = [{ element, exit: false }];
    while (stack.length) {
      const entry = stack.pop()!;
      if (entry.exit) { state.set(entry.element, 2); continue; }
      if (state.get(entry.element) === 1) throw new Error('Cannot capture cyclic SVG list marker references.');
      if (state.get(entry.element) === 2) continue;
      state.set(entry.element, 1); stack.push({ element: entry.element, exit: true });
      const reference = shapeReferences.get(entry.element) ?? gradientReferences.get(entry.element); if (reference) stack.push({ element: ids.get(reference)!, exit: false });
      for (const child of Array.from(entry.element.children)) stack.push({ element: child, exit: false });
    }
  }
  return { width: dimensions[0]!, height: dimensions[1]! };
}

/** Render each immutable marker at the actual uniform attempt scale. */
export function createSvgMarkerSceneFactory(doc: Document, sceneSvg: string, markers: readonly DeferredSvgMarker[]): PngSceneFactory {
  const cache = new Map<string, string>();
  return async ({ scaleX, scaleY, signal }) => {
    signal?.throwIfAborted();
    if (!markers.length) return sceneSvg;
    if (!Number.isFinite(scaleX) || !Number.isFinite(scaleY) || scaleX <= 0 || scaleY <= 0) throw new Error('Cannot preserve SVG marker geometry at this PNG scale.');
    const view = doc.defaultView; if (!view) throw new Error('Cannot render SVG marker without a browser document.');
    const markup = new view.DOMParser().parseFromString(sceneSvg, 'image/svg+xml');
    if (markup.querySelector('parsererror')) throw new Error('Cannot parse captured workflow scene.');
    const inFlight = new Map<string, Promise<string>>();
    const pendingMarkers = Promise.all(markers.map(async marker => {
      let a = marker.width; let b = marker.height;
      while (b) { const remainder = a % b; a = b; b = remainder; }
      const transform = marker.transform ?? IDENTITY_MARKER_TRANSFORM;
      const stretch = markerOutputStretch(transform, scaleX, scaleY);
      const multiple = Math.ceil(stretch * a);
      if (!Number.isSafeInteger(multiple) || multiple <= 0) throw new PngCanvasCapacityError();
      const density = multiple / a;
      const width = (marker.width / a) * multiple; const height = (marker.height / a) * multiple;
      if (!Number.isSafeInteger(width) || !Number.isSafeInteger(height) || width <= 0 || height <= 0) throw new PngCanvasCapacityError();
      const resampled = density !== scaleX || density !== scaleY || transform.a !== 1 || transform.b !== 0 || transform.c !== 0 || transform.d !== 1;
      const key = `${multiple}/${a}:${marker.data}`; const cached = cache.get(key);
      if (cached) return { token: marker.token, png: cached, density, resampled };
      let pending = inFlight.get(key);
      if (!pending) {
        pending = (async () => {
          const image = new view.Image(); image.src = marker.data;
          if (typeof image.decode !== 'function') throw new Error('Cannot verify SVG marker image decoding.');
          await image.decode(); signal?.throwIfAborted();
          if (image.naturalWidth !== marker.width || image.naturalHeight !== marker.height) throw new Error('Cannot preserve SVG list marker intrinsic dimensions.');
          const canvas = doc.createElement('canvas');
          try {
            canvas.width = width; canvas.height = height;
            if (canvas.width !== width || canvas.height !== height) throw new PngCanvasCapacityError();
            const context = canvas.getContext('2d'); if (!context) throw new PngCanvasCapacityError();
            context.drawImage(image, 0, 0, width, height);
            const png = canvas.toDataURL('image/png');
            if (!/^data:image\/png;base64,[a-z0-9+/=]+$/i.test(png)) throw new Error('Cannot encode SVG marker image.');
            return png;
          } finally { canvas.width = canvas.height = 0; }
        })();
        inFlight.set(key, pending);
      }
      const png = await pending; signal?.throwIfAborted(); cache.set(key, png);
      return { token: marker.token, png, density, resampled };
    }));
    const result = signal ? await new Promise<Awaited<typeof pendingMarkers>>((resolve, reject) => {
      const abort = () => { signal.removeEventListener('abort', abort); reject(signal.reason); };
      signal.addEventListener('abort', abort, { once: true });
      if (signal.aborted) abort();
      pendingMarkers.then(resolve, reject).finally(() => signal.removeEventListener('abort', abort));
    }) : await pendingMarkers;
    signal?.throwIfAborted();
    for (const marker of result) {
      const target = markup.querySelector(`[data-workflow-svg-marker="${marker.token}"]`) as HTMLElement | null;
      if (!target) throw new Error('Cannot locate captured SVG marker.');
      target.style.setProperty('list-style-image', `image-set(url("${marker.png}") ${marker.density}dppx)`);
      target.removeAttribute('data-workflow-svg-marker');
    }
    return { svg: new view.XMLSerializer().serializeToString(markup.documentElement), markerImageResampled: result.some(marker => marker.resampled) };
  };
}
