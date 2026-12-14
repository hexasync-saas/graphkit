export interface PngBounds { x: number; y: number; width: number; height: number }
export interface PngNode extends PngBounds {
  id: string; label: string;
  /** Host-measured visible glyph bounds in graph coordinates for the fallback SVG label. */
  labelBounds?: PngBounds;
}
/** Bounds must contain the whole route, including curves and labels. */
export interface PngEdge { id: string; path: string; bounds: PngBounds }
export interface PngTheme { background: string; nodeFill: string; nodeBorder: string; nodeText: string; edge: string; font: string }
export type PngSceneResult = string | { svg: string; markerImageResampled: boolean };
export type PngSceneFactory = (context: { pixelWidth: number; pixelHeight: number; scaleX: number; scaleY: number; signal?: AbortSignal }) => PngSceneResult | Promise<PngSceneResult>;
export interface PngGraph {
  nodes: readonly PngNode[]; edges: readonly PngEdge[]; theme: PngTheme;
  /** Trusted, self-contained SVG markup of the entire scene in graph coordinates, including its styles and resources. */
  sceneSvg?: string;
  /** Optional scale-aware scene; takes precedence over sceneSvg and is called for each attempt. */
  sceneSvgFactory?: PngSceneFactory;
  /** Bounds of custom visuals extending beyond the supplied nodes and routes. */
  extraBounds?: readonly PngBounds[];
  /** Host-verified fallback status; null or undefined means it is unknown. */
  fontFallback?: boolean | null;
}
/** The browser could not allocate or draw the requested canvas dimensions. */
export class PngCanvasCapacityError extends Error {
  constructor() { super('Browser canvas capacity was exceeded.'); this.name = 'PngCanvasCapacityError'; }
}
export type PngRasterizer = (svg: string, width: number, height: number, signal?: AbortSignal) => Promise<Blob>;
export interface PngExportOptions {
  format?: 'png'; scale?: number; rasterize?: PngRasterizer; signal?: AbortSignal;
  /** Host returns the full visible glyph bounds in graph coordinates, or null if unknown. */
  measureNodeLabel?: (node: Readonly<PngNode>, context: { theme: Readonly<PngTheme>; signal?: AbortSignal }) => PngBounds | null | Promise<PngBounds | null>;
  /** Null indicates that a supplied scene SVG, rather than fallback node labels, was used. */
  onReport?: (report: { requestedScale: number; effectiveScale: number; fontFallback: boolean | null; labelBoundsVerified: boolean | null; markerImageResampled?: boolean }) => void;
}

const escape = (text: string) => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&apos;');

/** Exports the full provided scene independently of the on-screen pan and zoom. */
export async function exportWorkflowPng(graph: PngGraph, options: PngExportOptions = {}): Promise<Blob> {
  if (typeof options.rasterize !== 'function') throw new Error('PNG rasterizer unavailable; provide a host rasterizer.');
  if (options.format !== undefined && options.format !== 'png') throw new Error('Unsupported format; supported format: png.');
  const scale = options.scale ?? 2;
  if (!Number.isFinite(scale) || scale <= 0) throw new TypeError('Export scale must be a positive finite number.');
  options.signal?.throwIfAborted();
  // A supplied scene may be bounded by extra visuals even without graph nodes.
  // Bounds alone are not content, so require a scene when neither nodes nor edges exist.
  if (!graph.nodes.length && !graph.edges.length && !((graph.sceneSvg || graph.sceneSvgFactory) && graph.extraBounds?.length)) throw new Error('The graph is empty; there is nothing to export.');
  if (options.measureNodeLabel !== undefined && typeof options.measureNodeLabel !== 'function') throw new TypeError('Invalid label measurement callback.');
  const nodes = graph.nodes.map(node => ({ ...node, ...(node.labelBounds ? { labelBounds: { ...node.labelBounds } } : {}) }));
  const edges = graph.edges.map(edge => ({ ...edge, bounds: { ...edge.bounds } }));
  const extraBounds = graph.extraBounds?.map(bounds => ({ ...bounds })) ?? [];
  const sceneSvg = graph.sceneSvg; const sceneSvgFactory = graph.sceneSvgFactory; const theme = { ...graph.theme }; const fontFallback = graph.fontFallback;
  if (sceneSvgFactory !== undefined && typeof sceneSvgFactory !== 'function') throw new TypeError('Invalid scene SVG factory.');
  const hasScene = sceneSvg !== undefined || sceneSvgFactory !== undefined;
  let labelBoundsVerified: boolean | null = hasScene ? null : true;
  const labelBounds: PngBounds[] = [];
  if (!hasScene) for (const node of nodes) {
    if (!node.label) continue;
    let bounds = node.labelBounds ?? null;
    if (!bounds && options.measureNodeLabel) {
      const pending = Promise.resolve(options.measureNodeLabel(Object.freeze({ ...node }), { theme: Object.freeze({ ...theme }), signal: options.signal }));
      if (options.signal) {
        const signal = options.signal;
        bounds = await new Promise<PngBounds | null>((resolve, reject) => {
          const abort = () => { signal.removeEventListener('abort', abort); reject(signal.reason); };
          signal.addEventListener('abort', abort, { once: true });
          if (signal.aborted) abort();
          pending.then(value => { signal.removeEventListener('abort', abort); resolve(value); }, error => { signal.removeEventListener('abort', abort); reject(error); });
        });
      } else bounds = await pending;
      options.signal?.throwIfAborted();
    }
    if (!bounds) { labelBoundsVerified = false; continue; }
    labelBounds.push({ ...bounds });
  }
  let left = Infinity; let top = Infinity; let right = -Infinity; let bottom = -Infinity;
  const sceneBounds: readonly PngBounds[] = [...nodes, ...edges.map(edge => edge.bounds), ...extraBounds, ...labelBounds];
  for (const bounds of sceneBounds) {
    if (![bounds.x, bounds.y, bounds.width, bounds.height].every(Number.isFinite) || bounds.width < 0 || bounds.height < 0) throw new TypeError('Invalid export bounds.');
    left = Math.min(left, bounds.x); top = Math.min(top, bounds.y);
    right = Math.max(right, bounds.x + bounds.width); bottom = Math.max(bottom, bounds.y + bounds.height);
  }
  const padding = 24;
  left -= padding; top -= padding; right += padding; bottom += padding;
  const w = right - left; const h = bottom - top;
  const paths = edges.map((e) => `<path d="${escape(e.path)}" fill="none" stroke="${escape(theme.edge)}" stroke-width="2" marker-end="url(#arrow)"/>`).join('');
  const nodeMarkup = nodes.map((n) => `<g><rect x="${n.x}" y="${n.y}" width="${n.width}" height="${n.height}" rx="8" fill="${escape(theme.nodeFill)}" stroke="${escape(theme.nodeBorder)}"/><text x="${n.x + 8}" y="${n.y + n.height / 2}" dominant-baseline="central" fill="${escape(theme.nodeText)}" style="font:${escape(theme.font)}">${escape(n.label)}</text></g>`).join('');
  const fallbackMarker = !hasScene ? `<defs><marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M 0 0 L 10 5 L 0 10 z" fill="${escape(theme.edge)}"/></marker></defs>` : '';
  let attemptScale = scale;
  for (;;) {
    options.signal?.throwIfAborted();
    const pixelWidth = Math.max(1, Math.ceil(w * attemptScale)); const pixelHeight = Math.max(1, Math.ceil(h * attemptScale));
    if (!Number.isSafeInteger(pixelWidth) || !Number.isSafeInteger(pixelHeight)) throw new RangeError('PNG dimensions exceed the supported numeric range.');
    try {
      let attemptScene = sceneSvg;
      let markerImageResampled: boolean | undefined;
      if (sceneSvgFactory) {
        const pendingScene = Promise.resolve(sceneSvgFactory({ pixelWidth, pixelHeight, scaleX: pixelWidth / w, scaleY: pixelHeight / h, signal: options.signal }));
        const signal = options.signal;
        const generated = signal ? await new Promise<PngSceneResult>((resolve, reject) => {
          const abort = () => { signal.removeEventListener('abort', abort); reject(signal.reason); };
          signal.addEventListener('abort', abort, { once: true });
          if (signal.aborted) abort();
          pendingScene.then(resolve, reject).finally(() => signal.removeEventListener('abort', abort));
        }) : await pendingScene;
        options.signal?.throwIfAborted();
        if (typeof generated === 'string') attemptScene = generated;
        else if (generated && typeof generated.svg === 'string' && typeof generated.markerImageResampled === 'boolean') { attemptScene = generated.svg; markerImageResampled = generated.markerImageResampled; }
        else throw new TypeError('Scene SVG factory must return a string or a scene result.');
      }
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="${left} ${top} ${w} ${h}">${fallbackMarker}<rect x="${left}" y="${top}" width="${w}" height="${h}" fill="${escape(theme.background)}"/>${attemptScene ?? `${paths}${nodeMarkup}`}</svg>`;
      const pending = options.rasterize(svg, pixelWidth, pixelHeight, options.signal);
      const signal = options.signal;
      const result = signal ? await new Promise<Blob>((resolve, reject) => {
        const abort = () => { signal.removeEventListener('abort', abort); reject(signal.reason); };
        signal.addEventListener('abort', abort, { once: true });
        if (signal.aborted) abort();
        pending.then(resolve, reject).finally(() => signal.removeEventListener('abort', abort));
      }) : await pending;
      if (result.type !== 'image/png' || result.size === 0) throw new Error('Rasterizer did not return a PNG image.');
      options.onReport?.({ requestedScale: scale, effectiveScale: Math.min(pixelWidth / w, pixelHeight / h), fontFallback: fontFallback ?? null, labelBoundsVerified, ...(markerImageResampled === undefined ? {} : { markerImageResampled }) });
      return result;
    } catch (error) {
      options.signal?.throwIfAborted();
      if (!(error instanceof PngCanvasCapacityError) || (pixelWidth === 1 && pixelHeight === 1)) throw error;
      attemptScale *= 0.85;
    }
  }
}

/** Browser rasterizer: the caller supplies the Document so the host controls the DOM environment. */
export function createBrowserPngRasterizer(doc: Document): PngRasterizer {
  return async (svg, width, height, signal) => {
    signal?.throwIfAborted();
    const view = doc.defaultView;
    if (!view) throw new Error('Cannot export PNG without a browser window.');
    // Chromium taints a canvas drawn from a blob: SVG containing foreignObject.
    // A self-contained data URL remains readable and lets toBlob export the image.
    const url = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
    const image = doc.createElement('img');
    await new Promise<void>((resolve, reject) => {
      const cleanup = () => { image.onload = image.onerror = null; signal?.removeEventListener('abort', abort); };
      const abort = () => { cleanup(); image.src = ''; reject(signal?.reason); };
      image.onload = () => { cleanup(); resolve(); };
      image.onerror = () => { cleanup(); reject(new Error('Unable to load workflow image.')); };
      signal?.addEventListener('abort', abort, { once: true });
      if (signal?.aborted) { abort(); return; }
      image.src = url;
    });
    const canvas = doc.createElement('canvas');
    try {
      canvas.width = width; canvas.height = height;
      if (canvas.width !== width || canvas.height !== height) throw new PngCanvasCapacityError();
      const context = canvas.getContext('2d');
      if (!context) throw new PngCanvasCapacityError();
      context.fillRect(width - 1, height - 1, 1, 1);
      if (context.getImageData(width - 1, height - 1, 1, 1).data[3] === 0) throw new PngCanvasCapacityError();
      context.clearRect(width - 1, height - 1, 1, 1);
      context.drawImage(image, 0, 0, width, height);
      signal?.throwIfAborted();
      return await new Promise<Blob>((resolve, reject) => {
        const abort = () => { signal?.removeEventListener('abort', abort); reject(signal?.reason); };
        signal?.addEventListener('abort', abort, { once: true });
        if (signal?.aborted) { abort(); return; }
        canvas.toBlob((blob) => {
          signal?.removeEventListener('abort', abort);
          if (blob) resolve(blob); else reject(new PngCanvasCapacityError());
        }, 'image/png');
      });
    } finally { canvas.width = canvas.height = 0; }
  };
}
