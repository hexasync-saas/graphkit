import { isWorkflowCanvasCapture } from './scene-canvas-capability.js';
import { collectWorkflowClippedTextShadows } from './scene-text-shadow.js';
import { snapshotWorkflowSvgUseCloneIntegrity } from './svg-use-clone-integrity.js';
import { snapshotWorkflowSvgUseCss, type WorkflowSvgUseCssSnapshot } from './svg-use-css-safety.js';
import { assertWorkflowUsePaintCompatible, cloneWorkflowUseDefinitions, cloneWorkflowSvgDefinitions, parseWorkflowSvgPaintReference, WorkflowDeclarativeUseUnsupportedError, type WorkflowSvgDependencyKind } from './edge-marker-export.js';
import { createWorkflowImageFetcher } from './scene-image-fetch.js';
import { embedWorkflowFontFaces, snapshotWorkflowFontFaces } from './scene-fonts.js';
import type { PngBounds } from './export-png.js';
import { hasWorkflowCssImport, isWorkflowImageDataUrl, normalizeWorkflowVendorBorderImage, resolveWorkflowCssImages } from './scene-css-resources.js';
import { collectWorkflowBoxShadowBounds, isWorkflowBoxShadowTransformSafe, isWorkflowBoxShadowZoomSafe } from './scene-box-shadow.js';
import { snapshotWorkflowCounters, type WorkflowCounterSnapshot } from './counter-snapshot.js';
import { collectWorkflowPseudoClipBoundsEach } from './scene-pseudo-clip.js';
import { restoreWorkflowScroll, workflowScrollScreenScale, isBinaryPowerOfTwo, divideScrollCoordinateExactly, subtractScrollCoordinateExactly, type WorkflowScrollRect, type WorkflowScrollSnapshot } from './scene-scroll.js';
import { isWorkflowNonExpandingFilter, WorkflowUnmeasurableAncestorInkError, workflowAncestorInkBounds } from './scene-ancestor-ink.js';
import { snapshotMarkerCounterStyles } from './scene-counter-styles.js';
import { setWorkflowStyleDeclarations, type WorkflowStyleDeclaration } from './scene-style-declarations.js';
import { createSvgMarkerSceneFactory, normalizeSvgMarkerData, validateStaticMarkerSvg, type DeferredSvgMarker } from './svg-marker-scene.js';
import type { PngSceneFactory } from './export-png.js';
import { hasMarkerImageSignature, selectUnambiguousMarkerImage } from './marker-image-set.js';
import { composeMarkerTransform, parseMarkerIndividualTransform, parseMarkerTransform, type MarkerLinearTransform } from './marker-transform.js';

const isCssContentImage = (value: string): boolean => /^\s*(?:url|(?:-webkit-)?(?:image-set|cross-fade)|(?:repeating-)?(?:linear|radial|conic)-gradient)\s*\(/i.test(value);
const isCssContentResource = (value: string): boolean => /^\s*(?:url|(?:-webkit-)?(?:image-set|cross-fade))\s*\(/i.test(value);
const isUnsupportedCssContentImage = (value: string): boolean => /^\s*(?:image|element|paint)\s*\(/i.test(value);

/** Computed gradients are self-contained CSS images; unresolved functions are not. */
function isStaticMarkerGradient(value: string): boolean {
  return /^(?:repeating-)?(?:linear|radial|conic)-gradient\(/i.test(value) && value.endsWith(')')
    && !/\\|\/\*|(?:url|var|attr|paint|env)\s*\(/i.test(value);
}

/** Detect unresolved CSS functions without mistaking literal text for a function. */
export function hasUnresolvedGeneratedContent(content: string): boolean {
  const nameCharacter = (char: string) => /[a-zA-Z0-9_-]/.test(char) || char.charCodeAt(0) >= 0x80;
  let index = 0;
  while (index < content.length) {
    const char = content[index]!;
    if (char === '"' || char === "'") {
      const quote = char; index++;
      while (index < content.length && content[index] !== quote) {
        if (content[index] === '\\') index++;
        index++;
      }
      if (index >= content.length) return true;
      index++; continue;
    }
    if (char === '/' && content[index + 1] === '*') {
      const end = content.indexOf('*/', index + 2);
      if (end < 0) return true;
      index = end + 2; continue;
    }
    if (!nameCharacter(char) && char !== '\\') { index++; continue; }
    let name = '';
    while (index < content.length) {
      const current = content[index]!;
      if (nameCharacter(current)) { name += current; index++; continue; }
      if (current !== '\\') break;
      index++;
      if (index >= content.length) return true;
      const hex = content.slice(index).match(/^[0-9a-fA-F]{1,6}/)?.[0];
      if (hex) {
        const code = parseInt(hex, 16); name += String.fromCodePoint(code === 0 || code > 0x10ffff || (code >= 0xd800 && code <= 0xdfff) ? 0xfffd : code); index += hex.length;
        if (/\s/.test(content[index] ?? '')) { if (content[index] === '\r' && content[index + 1] === '\n') index++; index++; }
      } else { name += content[index]!; index++; }
    }
    let next = index;
    while (next < content.length) {
      if (/\s/.test(content[next]!)) { next++; continue; }
      if (content[next] === '/' && content[next + 1] === '*') { const end = content.indexOf('*/', next + 2); if (end < 0) return true; next = end + 2; continue; }
      break;
    }
    if (content[next] === '(' && ['counter', 'counters', 'attr'].includes(name.toLowerCase())) return true;
  }
  return false;
}

function generatedText(content: string): string | undefined {
  let i = 0; let result = ''; let count = 0;
  while (i < content.length) {
    while (/\s/.test(content[i] ?? '')) i++;
    if (i >= content.length || content[i] === '/') break;
    const quote = content[i++]; if (quote !== '"' && quote !== "'") return undefined;
    let raw = ''; let closed = false;
    while (i < content.length) { const character = content[i++]!; if (character === quote) { closed = true; break; } if (character === '\\' && i < content.length) raw += character + content[i++]!; else raw += character; }
    if (!closed) return undefined;
    result += raw.replace(/\\([0-9a-fA-F]{1,6})(?:\r\n|[\t\n\f\r ])?|\\([^\r\n\f])/g, (_value, hex: string | undefined, char: string | undefined) => hex ? String.fromCodePoint(Math.min(parseInt(hex, 16) || 0xfffd, 0x10ffff)) : char ?? ''); count++;
  }
  return count ? result : undefined;
}

/** Parse the CSSOM form of a generated image/text sequence for isolated measurement. */
function generatedImageText(content: string): ({ image: string } | { text: string })[] | undefined {
  const parts: ({ image: string } | { text: string })[] = [];
  const imagePattern = /url\("((?:[^"\\]|\\.)*)"\)/iy;
  let index = 0;
  while (index < content.length) {
    while (/\s/.test(content[index] ?? '')) index++;
    if (index >= content.length || content[index] === '/') break;
    const start = index;
    imagePattern.lastIndex = index; const image = imagePattern.exec(content);
    if (image) {
      const decoded = generatedText(`"${image[1]}"`);
      if (!decoded || !isWorkflowImageDataUrl(decoded)) return undefined;
      parts.push({ image: decoded }); index += image[0].length; continue;
    }
    const quote = content[index++];
    if (quote !== '"' && quote !== "'") return undefined;
    let closed = false;
    while (index < content.length) { const char = content[index++]!; if (char === quote) { closed = true; break; } if (char === '\\' && index < content.length) index++; }
    if (!closed) return undefined;
    const text = generatedText(content.slice(start, index)); if (text === undefined) return undefined;
    parts.push({ text });
  }
  return parts.some(part => 'image' in part) && parts.some(part => 'text' in part) ? parts : undefined;
}

/** A CSS string, escaped as code points so quotes, slashes and newlines stay text. */
function cssTextLiteral(text: string): string {
  let encoded = '"';
  for (const char of text) {
    const code = char.codePointAt(0)!;
    if (code === 0 || (code >= 0xd800 && code <= 0xdfff)) throw new TypeError('Generated text contains a character CSS cannot preserve.');
    encoded += `\\${code.toString(16)} `;
  }
  return `${encoded}"`;
}

function maskPasswordValue(value: string): string {
  let length = 0;
  for (const _segment of typeof Intl.Segmenter === 'function' ? new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(value) : value) length++;
  return '•'.repeat(length);
}

/** Font-only rules cannot change selectors when a blank option is appended. */
function selectSafeFontCss(css: string, doc: Document): boolean {
  if (!css.trim()) return true;
  const Constructor = doc.defaultView?.CSSStyleSheet;
  if (!Constructor) return false;
  try {
    const sheet = new Constructor();
    if (typeof sheet.replaceSync !== 'function' || hasWorkflowCssImport(css)) return false;
    sheet.replaceSync(css);
    return [...sheet.cssRules].every(rule => rule.type === 5);
  } catch { return false; }
}

export interface WorkflowSceneCaptureOptions {
  /** Complete scene bounds in graph coordinates, including route geometry and labels. */
  bounds: PngBounds;
  /** Resolve external images to self-contained data URLs. */
  resolveImage?: (url: string, signal?: AbortSignal) => Promise<string>;
  /** Supply an attested static frame with the same intrinsic dimensions as the source image. */
  resolveImageSnapshot?: (element: HTMLImageElement, context: { currentSrc: string; signal?: AbortSignal }) => string | undefined | Promise<string | undefined>;
  /** Supply a host-attested static canvas frame, or undefined to retain the normal pixel capture. */
  resolveCanvasSnapshot?: (element: HTMLCanvasElement, context: { signal?: AbortSignal }) => string | undefined | Promise<string | undefined>;
  /** Supply a static image for a video or iframe that the browser cannot capture itself. */
  resolveMediaSnapshot?: (element: HTMLVideoElement | HTMLIFrameElement, context: { kind: 'video' | 'iframe'; signal?: AbortSignal }) => Promise<string>;
  /** Exact visible outside-marker bounds in graph coordinates, including effects and transforms. */
  resolveMarkerBounds?: (element: Element, context: { signal?: AbortSignal }) => PngBounds | Promise<PngBounds>;
  /** Host resolves the entire textual pseudo content in its original counter context. */
  resolveGeneratedText?: (element: Element, context: { pseudo: '::before' | '::after'; content: string; signal?: AbortSignal }) => string | Promise<string>;
  /** Host-attested exact transform CSS for a pseudo; undefined retains the computed value. */
  resolvePseudoTransform?: (element: Element, context: { pseudo: '::before' | '::after'; computedTransform: string; signal?: AbortSignal }) => string | undefined | Promise<string | undefined>;
  /** Full visible bounds of a generated pseudo, in graph coordinates after clone projection. */
  resolvePseudoBounds?: (element: Element, context: { pseudo: '::before' | '::after'; content: string; ownerBounds: Readonly<PngBounds>; signal?: AbortSignal }) => PngBounds | Promise<PngBounds>;
  /** Full visible bounds of an ancestor subtree after an otherwise unmeasurable effect. */
  resolveAncestorInkBounds?: (element: Element | null, context: { ownerBounds: Readonly<PngBounds>; tagName: string; effects: Readonly<{ boxShadow: string; outlineStyle: string; borderImageOutset: string; filter: string; backdropFilter: string }>; signal?: AbortSignal }) => PngBounds | Promise<PngBounds>;
  /** Host-attested full visible bounds of unbounded direct HTML text shadow, in scene coordinates. */
  resolveTextShadowBounds?: (element: Element, context: { ownerBounds: Readonly<PngBounds>; textShadow: string; signal?: AbortSignal }) => PngBounds | Promise<PngBounds>;
  /** Self-contained @font-face rules supplied by the host, if applicable. */
  fontCss?: string;
  /** Host-verified fallback status; omit when actual font use is unknown. */
  fontFallback?: boolean;
  signal?: AbortSignal;
  /** Remove transient selection/hover/trace from the detached clone only. */
  prepareClone?: (clone: HTMLElement) => void;
  /** Adjust geometry after the detached clone has been laid out in its measurement document. */
  prepareMeasuredClone?: (clone: HTMLElement) => void;
  /** @internal Keep an isolated host stage alive while a callback still uses it. */
  onPendingWork?: (work: Promise<unknown>) => void;
  /** @internal Cancel sibling resources after a resource failure. */
  onResourceFailure?: (error: unknown) => void;
  /** Measure selected cloned visuals in a script-free, offscreen document, outside the live canvas. */
  measureClone?: { width: number; height: number; selectors: readonly string[] };
}

export interface WorkflowSceneCapture {
  sceneSvg: string;
  extraBounds: PngBounds[];
  /** Null means the host did not determine whether fallback occurred. */
  fontFallback: boolean | null;
}

export interface WorkflowScaleAwareSceneCapture {
  sceneSvgFactory: PngSceneFactory;
  extraBounds: PngBounds[];
  fontFallback: boolean | null;
}

/** Capture a static scene as a scale-aware factory for PNG export. */
export async function captureWorkflowSceneWithScaleFactory(scene: HTMLElement, options: WorkflowSceneCaptureOptions): Promise<WorkflowScaleAwareSceneCapture> {
  const capture = await captureWorkflowSceneInternal(scene, options, true);
  return { sceneSvgFactory: createSvgMarkerSceneFactory(scene.ownerDocument, capture.sceneSvg, capture.deferredMarkers), extraBounds: capture.extraBounds, fontFallback: capture.fontFallback };
}

/**
 * Clone a rendered scene for PNG export. The caller must first await layout and supply complete
 * graph-coordinate bounds. The clone is independent of the viewport and never modifies the live
 * scene. The host supplies embedded fonts and resolves image bytes; inaccessible resources fail
 * instead of silently creating an incomplete image. Media resolvers supply pixels for frames
 * that cannot be read directly; generated content is materialized as scoped CSS in the clone.
 */
export async function captureWorkflowScene(scene: HTMLElement, options: WorkflowSceneCaptureOptions): Promise<WorkflowSceneCapture> {
  const { sceneSvg, extraBounds, fontFallback } = await captureWorkflowSceneInternal(scene, options, false);
  return { sceneSvg, extraBounds, fontFallback };
}

async function captureWorkflowSceneInternal(scene: HTMLElement, options: WorkflowSceneCaptureOptions, deferSvgMarkers: boolean): Promise<WorkflowSceneCapture & { deferredMarkers: DeferredSvgMarker[] }> {
  const { bounds, signal } = options;
  signal?.throwIfAborted();
  if ((options.resolvePseudoBounds || options.resolveAncestorInkBounds || options.resolvePseudoTransform || options.resolveTextShadowBounds) && !options.measureClone) throw new TypeError('Pseudo and ancestor resolution requires clone measurement.');
  if (![bounds.x, bounds.y, bounds.width, bounds.height].every(Number.isFinite) || bounds.width <= 0 || bounds.height <= 0) {
    throw new TypeError('Invalid scene bounds.');
  }
  const doc = scene.ownerDocument;
  const view = doc.defaultView;
  if (!scene.isConnected || !view) throw new Error('Cannot capture an unmounted workflow scene.');
  const automaticFaces = options.fontCss === undefined ? snapshotWorkflowFontFaces(doc) : undefined;
  let automaticFonts: Awaited<ReturnType<typeof embedWorkflowFontFaces>> | undefined;
  let fontCss = options.fontCss;
  if (fontCss && hasWorkflowCssImport(fontCss)) throw new Error('Cannot embed an imported font stylesheet in the workflow scene.');
  let sandbox: HTMLIFrameElement | undefined;
  let targetDocument = doc;
  if (options.measureClone) {
    if (!doc.body || !Number.isFinite(options.measureClone.width) || !Number.isFinite(options.measureClone.height) || options.measureClone.width < 0 || options.measureClone.height < 0) throw new TypeError('Invalid scene measurement pane.');
    sandbox = doc.createElement('iframe'); sandbox.setAttribute('sandbox', 'allow-same-origin'); sandbox.setAttribute('aria-hidden', 'true'); sandbox.tabIndex = -1;
    Object.assign(sandbox.style, { position: 'fixed', left: '0', top: '0', width: `${Math.max(1, options.measureClone.width)}px`, height: `${Math.max(1, options.measureClone.height)}px`, border: '0', opacity: '0', pointerEvents: 'none', zIndex: '-2147483648' });
    try {
      doc.body.append(sandbox); targetDocument = sandbox.contentDocument!;
      if (!targetDocument) throw new Error('Cannot create a scene measurement document.');
      // SVG images use standards mode. An initial about:blank iframe is in quirks
      // mode, which can measure different line boxes for the same generated text.
      // A host may enforce Trusted Types without permitting a default policy; in
      // that case retain the previous sandbox behavior rather than requiring one.
      targetDocument.open();
      try { targetDocument.write('<!doctype html><html><head></head><body></body></html>'); }
      catch (error) { if (!(error instanceof targetDocument.defaultView!.TypeError) || !('trustedTypes' in view)) throw error; }
      finally { targetDocument.close(); }
      const csp = targetDocument.createElement('meta'); csp.httpEquiv = 'Content-Security-Policy'; csp.content = "default-src 'none'; img-src data:; font-src data:; style-src 'unsafe-inline'"; targetDocument.head.append(csp);
      targetDocument.body.style.margin = '0';
    } catch (error) { sandbox.remove(); throw error; }
  }
  let sourceChanged = false;
  let sourceObserver = options.resolvePseudoBounds || options.resolveAncestorInkBounds || options.resolvePseudoTransform || options.resolveImageSnapshot || options.resolveCanvasSnapshot || options.resolveTextShadowBounds ? new view.MutationObserver(() => { sourceChanged = true; }) : undefined;
  try {
  sourceObserver?.observe(scene, { subtree: true, childList: true, attributes: true, characterData: true });
  const baseUri = doc.baseURI;
  const resolveImageSource = options.resolveImage ?? createWorkflowImageFetcher(view);
  const track = <T>(pending: Promise<T>): Promise<T> => { options.onPendingWork?.(pending); return pending; };
  const resolveImage = (url: string, resourceSignal?: AbortSignal) => track(resolveImageSource(url, resourceSignal));
  // Build in a document without a browsing context first: importing an <img src> directly
  // into the measurement frame can start a request before its bytes are resolved.
  const inertDocument = doc.implementation.createHTMLDocument('');
  const inertClone = inertDocument.importNode(scene, true) as HTMLElement;
  // A normal DOM clone omits shadow trees. Flatten a small, verifiable subset
  // into the inert clone before any resource can load or host callback runs.
  // More complex composition must fail explicitly rather than export blank.
  const shadowOriginals = new Set<Element>();
  const shadowHosts = new Set<Element>();
  const originalByInert = new WeakMap<Element, Element>();
  const pendingShadow: { source: Element; copy: Element; inShadow: boolean }[] = [{ source: scene, copy: inertClone, inShadow: false }];
  const slottedNodes = new WeakMap<Element, readonly Node[]>();
  let hasShadow = false;
  while (pendingShadow.length) {
    const { source, copy, inShadow } = pendingShadow.pop()!; originalByInert.set(copy, source); if (inShadow) shadowOriginals.add(source);
    if (source.shadowRoot) {
      hasShadow = true;
      shadowHosts.add(source);
      const shadow = source.shadowRoot;
      if (!sandbox) throw new Error('Shadow renderer capture requires an isolated measurement document.');
      if (!sandbox && source.localName.includes('-')) throw new Error('Custom-element shadow capture requires an isolated measurement document.');
      sourceObserver?.observe(shadow, { subtree: true, childList: true, attributes: true, characterData: true });
      if (shadow.querySelector('input,textarea,select,iframe,video,canvas,progress,meter,ul,ol,li,link,slot slot') || [...shadow.querySelectorAll('*')].some(element => element.localName.includes('-') && !element.shadowRoot)) throw new Error('Cannot capture this shadow renderer.');
      for (const style of shadow.querySelectorAll('style')) {
        if (style.parentNode !== shadow) throw new Error('Cannot capture nested shadow styles.');
      }
      if (!options.fontCss) {
        const rules: CSSRule[] = [];
        for (const sheet of [...shadow.querySelectorAll('style')].map(style => style.sheet).concat([...(shadow.adoptedStyleSheets ?? [])])) {
          if (!sheet) throw new Error('Cannot inspect shadow renderer styles.');
          try { for (const rule of sheet.cssRules) rules.push(rule); } catch (error) { throw new Error('Cannot inspect shadow renderer styles.', { cause: error }); }
        }
        while (rules.length) { const rule = rules.pop()!; if (rule.type === 3 || rule.type === 5) throw new Error('Shadow renderer fonts require fontCss.'); if ('cssRules' in rule) for (const child of (rule as CSSGroupingRule).cssRules) rules.push(child); }
      }
      const nodes = [...shadow.childNodes].filter(node => !(node.nodeType === 1 && (node as Element).localName === 'style'));
      if (nodes.some(node => node.nodeType === 3 && node.textContent?.trim())) throw new Error('Cannot measure unwrapped shadow text.');
      const fragment = inertDocument.createDocumentFragment();
      for (const node of nodes) fragment.appendChild(inertDocument.importNode(node, true));
      copy.replaceChildren(fragment);
      const children = nodes.filter((node): node is Element => node.nodeType === 1); const cloned = [...copy.children];
      for (let i = children.length - 1; i >= 0; i--) pendingShadow.push({ source: children[i]!, copy: cloned[i]!, inShadow: true });
    } else if (inShadow && source.localName === 'slot') {
      const assigned = (source as HTMLSlotElement).assignedNodes(); const nodes = assigned.length ? assigned : [...source.childNodes];
      for (const node of nodes) if (node.nodeType === 1) {
        const element = node as Element;
        if (element.matches('slot,style,input,textarea,select,iframe,video,canvas,progress,meter,ul,ol,li,link') || element.querySelector('slot,style,input,textarea,select,iframe,video,canvas,progress,meter,ul,ol,li,link') || [element, ...element.querySelectorAll('*')].some(item => item.localName.includes('-') && !item.shadowRoot)) throw new Error('Cannot capture this slotted shadow renderer.');
      }
      slottedNodes.set(source, nodes);
      const fragment = inertDocument.createDocumentFragment();
      for (const node of nodes) fragment.appendChild(inertDocument.importNode(node, true));
      copy.replaceChildren(fragment);
      const children = nodes.filter((node): node is Element => node.nodeType === 1); const cloned = [...copy.children];
      for (let i = children.length - 1; i >= 0; i--) pendingShadow.push({ source: children[i]!, copy: cloned[i]!, inShadow: true });
    } else {
      const sourceChildren = [...source.children]; const cloned = [...copy.children];
      for (let i = sourceChildren.length - 1; i >= 0; i--) pendingShadow.push({ source: sourceChildren[i]!, copy: cloned[i]!, inShadow });
    }
  }
  if (hasShadow && (options.fontCss !== undefined || !automaticFaces || automaticFaces.uncertain || automaticFaces.faces.length)) throw new Error('Cannot verify shadow renderer fonts in the workflow scene.');
  if (hasShadow && (scene.querySelector('style,link[rel~="stylesheet" i]') || (options.fontCss && !selectSafeFontCss(options.fontCss, doc)))) throw new Error('Cannot preserve shadow renderer style isolation in this scene.');
  // Scrub password attributes and live values before any host clone callback,
  // including controls later skipped because they are hidden.
  for (const element of [inertClone, ...inertClone.querySelectorAll('input')]) {
    if (element.localName !== 'input' || element.namespaceURI !== 'http://www.w3.org/1999/xhtml') continue;
    const input = element as HTMLInputElement;
    if (input.type === 'password') { input.removeAttribute('value'); input.value = ''; }
  }
  for (const image of inertClone.querySelectorAll('img, svg image')) {
    image.removeAttribute('src'); image.removeAttribute('srcset'); image.removeAttribute('sizes');
    if (image.namespaceURI === 'http://www.w3.org/2000/svg') { image.removeAttribute('href'); image.removeAttributeNS('http://www.w3.org/1999/xlink', 'href'); }
  }
  // Freeze <picture> to the source img.currentSrc selected in the live document.
  // SVG image documents cannot fetch its <source> candidates, and retaining
  // them would override the embedded data URL assigned to the cloned <img>.
  for (const source of inertClone.querySelectorAll('picture > source')) { source.removeAttribute('srcset'); source.removeAttribute('sizes'); }
  for (const media of inertClone.querySelectorAll('iframe, video, video source')) { media.removeAttribute('src'); media.removeAttribute('srcdoc'); media.removeAttribute('poster'); }
  for (const element of [inertClone, ...inertClone.querySelectorAll('*')]) (element as HTMLElement | SVGElement).style?.removeProperty('background-image');
  if (inertClone.localName === 'img') { inertClone.removeAttribute('src'); inertClone.removeAttribute('srcset'); inertClone.removeAttribute('sizes'); }
  let clone = targetDocument.importNode(inertClone, true) as HTMLElement;
  const originals = [inertClone, ...inertClone.querySelectorAll('*')].map(element => originalByInert.get(element)!);
  const copies = [clone, ...clone.querySelectorAll('*')];
  const originalForCopy = new WeakMap<Element, Element>();
  const copyForOriginal = new WeakMap<Element, Element>();
  for (let i = 0; i < copies.length; i++) { originalForCopy.set(copies[i]!, originals[i]!); copyForOriginal.set(originals[i]!, copies[i]!); }
  const listStructure = new WeakMap<Element, boolean>();
  const listContainsOnlyClonedChildren = new WeakMap<Element, boolean>();
  const images: (() => Promise<void>)[] = [];
  const backgrounds = new WeakMap<Element, string>();
  const cssImages = new Map<string, Promise<string>>();
  const markerImageDecodes = new Map<string, Promise<void>>();
  const deferredMarkers: DeferredSvgMarker[] = [];
  // CSSStyleDeclaration returned by getComputedStyle is live. Snapshot all element
  // and relevant pseudo declarations in this synchronous pass before any host
  // resolver can await or change styles on a later element.
  const elementStyles = new WeakMap<Element, CSSStyleDeclaration>();
  const textProperties = ['text-shadow', 'visibility', 'display', 'opacity', 'font-family', 'font-size', 'font-style', 'font-weight', 'font-stretch', 'line-height', 'letter-spacing', 'word-spacing', 'direction', 'writing-mode', 'transform'];
  const textOwnerSnapshot = (owner: Element) => {
    const style = owner.ownerDocument.defaultView!.getComputedStyle(owner);
    const rect = owner.getBoundingClientRect();
    const ranges = [...owner.childNodes].filter(node => node.nodeType === 3).map(node => {
      const range = owner.ownerDocument.createRange(); range.selectNode(node);
      const values = [...range.getClientRects()].map(rect => [rect.left, rect.top, rect.right, rect.bottom]); range.detach(); return values;
    });
    return JSON.stringify([textProperties.map(name => style.getPropertyValue(name)), [rect.left, rect.top, rect.right, rect.bottom], ranges]);
  };
  const initialTextOwners = new WeakMap<Element, string>();

  const sourceShadowTransformSafe = new WeakMap<Element, boolean>();
  const pseudoStyles = new WeakMap<Element, Map<string, CSSStyleDeclaration>>();
  let unresolvedPseudo = false;
  const sourceScroll = new WeakMap<Element, WorkflowScrollSnapshot>();
  const sourceRects = new WeakMap<Element, WorkflowScrollRect>();
  let hasSourceScroll = false;
  const sourceParents = new WeakMap<Element, Element | null>();
  const sourceChildren = new WeakMap<Element, Element[]>();
  const sourceListAttributes = new WeakMap<Element, { start: string | null; reversed: string | null; type: string | null; value: string | null }>();
  const formState = new WeakMap<Element, { type?: string; checked?: boolean; indeterminate?: boolean; fileCount?: number; value?: string; selected?: boolean; selectedIndex?: number; multiple?: boolean; size?: number; optionCount?: number }>();
  const imageSource = new WeakMap<Element, string>();
  const hiddenShadowImages = new Map<HTMLElement, 'display' | 'visibility'>();
  const hiddenShadowImageSources = new Map<HTMLImageElement, { src: string; width: number; height: number; complete: boolean }>();
  const imageSnapshotDimensions = new WeakMap<Element, { width: number; height: number }>();
  const imageSnapshotClones = new Map<Element, { source: Element; src: string | null; srcset: string | null; parent: Node | null; content: string; priority: string }>();
  const canvasSnapshotDimensions = new WeakMap<HTMLCanvasElement, { width: number; height: number }>();
  const canvasSnapshotClones = new Map<HTMLImageElement, { source: HTMLCanvasElement; parent: Node | null; src: string; geometry: string }>();
  const canvasCloneGeometry = (element: Element) => {
    const style = (element as HTMLElement).style;
    const properties = ['width', 'height', 'min-width', 'max-width', 'min-height', 'max-height', 'box-sizing', 'display', 'visibility', 'opacity', 'transform', 'content'];
    return JSON.stringify([element.getAttribute('id'), element.getAttribute('class'), element.getAttribute('width'), element.getAttribute('height'), properties.map(name => [style.getPropertyValue(name), style.getPropertyPriority(name)])]);
  };
  const cssResourceStyles = new Map<Element, Map<string, string | undefined>>();
  const capturePseudo = typeof view.CSS?.supports === 'function' && view.CSS.supports('selector(::before)');
  const copyComputed = (computed: CSSStyleDeclaration) => {
    const snapshot = targetDocument.createElement('span').style; const declarations: WorkflowStyleDeclaration[] = [];
    for (let property = 0; property < computed.length; property++) {
      const name = computed.item(property); const value = computed.getPropertyValue(name);
      if (value && name !== '-webkit-border-image') declarations.push([name, value, computed.getPropertyPriority(name)]);
    }
    setWorkflowStyleDeclarations(snapshot, declarations);
    return snapshot;
  };
  for (let i = 0; i < originals.length; i++) {
    const source = originals[i]!;
    const copy = copies[i]!;
    signal?.throwIfAborted();
    sourceParents.set(source, source.parentElement);
    sourceChildren.set(source, [...source.children]);
    sourceListAttributes.set(source, { start: source.getAttribute('start'), reversed: source.getAttribute('reversed'), type: source.getAttribute('type'), value: source.getAttribute('value') });
    const scrollElement = source as HTMLElement;
    const scroll = { left: scrollElement.scrollLeft ?? 0, top: scrollElement.scrollTop ?? 0, clientWidth: scrollElement.clientWidth ?? 0, clientHeight: scrollElement.clientHeight ?? 0, scrollWidth: scrollElement.scrollWidth ?? 0, scrollHeight: scrollElement.scrollHeight ?? 0 };
    sourceScroll.set(source, scroll); hasSourceScroll ||= scroll.left !== 0 || scroll.top !== 0;
    if (options.resolveCanvasSnapshot && source.localName === 'canvas' && source.namespaceURI === 'http://www.w3.org/1999/xhtml') {
      const canvas = source as HTMLCanvasElement; canvasSnapshotDimensions.set(canvas, { width: canvas.width, height: canvas.height });
    }
    if (source.localName === 'input' && source.namespaceURI === 'http://www.w3.org/1999/xhtml') {
      const input = source as HTMLInputElement;
      const value = input.value;
      formState.set(source, { type: input.type, checked: input.checked, indeterminate: input.indeterminate, fileCount: input.files?.length ?? 0, value: input.type === 'password' ? maskPasswordValue(value) : value });
    } else if (source.localName === 'select' && source.namespaceURI === 'http://www.w3.org/1999/xhtml') {
      const select = source as HTMLSelectElement;
      formState.set(source, { selectedIndex: select.selectedIndex, multiple: select.multiple, size: select.size, optionCount: select.options.length });
    } else if (source.localName === 'textarea' && source.namespaceURI === 'http://www.w3.org/1999/xhtml') formState.set(source, { value: (source as HTMLTextAreaElement).value });
    else if (source.localName === 'option' && source.namespaceURI === 'http://www.w3.org/1999/xhtml') formState.set(source, { selected: (source as HTMLOptionElement).selected });
    if (source.localName === 'img') {
      const image = source as HTMLImageElement;
      imageSource.set(source, image.currentSrc || image.src);
      if (options.resolveImageSnapshot) imageSnapshotDimensions.set(source, { width: image.naturalWidth, height: image.naturalHeight });
    }
    else if (source.namespaceURI === 'http://www.w3.org/2000/svg' && source.localName === 'image') imageSource.set(source, source.getAttribute('href') || source.getAttributeNS('http://www.w3.org/1999/xlink', 'href') || '');
    const liveComputed = view.getComputedStyle(source);
    const computed = copyComputed(liveComputed);
    sourceShadowTransformSafe.set(source, source === scene ? isWorkflowBoxShadowZoomSafe(source) : isWorkflowBoxShadowTransformSafe(source, computed));
    if (shadowOriginals.has(source) && source.namespaceURI === 'http://www.w3.org/2000/svg') {
      const supported = new Set(['svg', 'g', 'path', 'rect', 'circle', 'ellipse', 'line', 'polyline', 'polygon', 'defs', 'linearGradient', 'radialGradient', 'stop', 'use']);
      const gradient = ['linearGradient', 'radialGradient'].includes(source.localName);
      const definition = ['g', 'path', 'rect', 'circle', 'ellipse', 'line', 'polyline', 'polygon'].includes(source.localName) && !!source.closest('defs');
      if (!supported.has(source.localName) || (source.hasAttribute('id') && !gradient && !definition) || (!gradient && source.localName !== 'use' && (source.hasAttribute('href') || source.hasAttributeNS('http://www.w3.org/1999/xlink', 'href'))) || computed.animationName !== 'none' || [...source.attributes].some(attribute => !['fill', 'stroke', 'style'].includes(attribute.localName) && /url\s*\(/i.test(attribute.value)) || [...Array(computed.length)].some((_, index) => { const name = computed.item(index); return !['fill', 'stroke'].includes(name) && /url\s*\(/i.test(computed.getPropertyValue(name)); })) throw new Error('Cannot capture referenced or unsupported shadow SVG.');
      if (source.localName === 'svg' && (source.parentElement?.namespaceURI === 'http://www.w3.org/2000/svg' || computed.overflowX !== 'hidden' || computed.overflowY !== 'hidden')) throw new Error('Cannot bound shadow SVG ink.');
    }
    if (shadowOriginals.has(source) && source.localName === 'img') {
      const image = source as HTMLImageElement;
      const content = computed.getPropertyValue('content');
      const unloaded = !image.complete || !image.naturalWidth || !image.naturalHeight;
      const hiddenByDisplay = computed.display === 'none';
      const hiddenByVisibility = computed.visibility === 'hidden' && computed.display !== 'contents' && image.getClientRects().length > 0;
      const inactivePseudos = hiddenByDisplay || !unloaded || !hiddenByVisibility || (['::before', '::after'] as const).every(pseudo => {
        const value = view.getComputedStyle(image, pseudo).content;
        return !value || value === 'none' || value === 'normal';
      });
      if (!isCssContentImage(content) && unloaded && (hiddenByDisplay || hiddenByVisibility) && inactivePseudos && (!content || content === 'normal' || content === 'none')) {
        const hidden = copy as HTMLElement; hidden.removeAttribute('src'); hidden.removeAttribute('srcset'); hidden.removeAttribute('sizes'); hiddenShadowImages.set(hidden, hiddenByDisplay ? 'display' : 'visibility');
        if (!hiddenByDisplay) {
          hiddenShadowImageSources.set(image, { src: image.currentSrc || image.src, width: image.naturalWidth, height: image.naturalHeight, complete: image.complete });
          if (!sourceObserver) {
            sourceObserver = new view.MutationObserver(() => { sourceChanged = true; });
            sourceObserver.observe(scene, { subtree: true, childList: true, attributes: true, characterData: true });
            for (const host of shadowHosts) if (host.shadowRoot) sourceObserver.observe(host.shadowRoot, { subtree: true, childList: true, attributes: true, characterData: true });
          }
        }
      } else if ((!isCssContentImage(content) && (unloaded || (content && content !== 'normal' && content !== 'none'))) || (isCssContentImage(content) && source.childNodes.length)) throw new Error('Cannot capture an unloaded or CSS-replaced shadow image.');
    }
    if (shadowOriginals.has(source) || source.shadowRoot) {
      const ink = ['text-shadow', 'box-shadow', 'filter', 'backdrop-filter', 'text-decoration-line', 'text-emphasis-style'];
      const outset = computed.getPropertyValue('border-image-outset'); const stroke = computed.getPropertyValue('-webkit-text-stroke-width');
      if (ink.some(name => { const value = computed.getPropertyValue(name); return value && value !== 'none'; }) || (computed.outlineStyle && !['none', 'hidden'].includes(computed.outlineStyle)) || (outset && !/^0(?:px)?(?:\s+0(?:px)?){0,3}$/.test(outset)) || (stroke && !/^0(?:px)?$/.test(stroke))) throw new Error('Cannot measure shadow renderer ink in the workflow scene.');
    }
    elementStyles.set(source, computed);
    if (options.resolveTextShadowBounds && source.namespaceURI === 'http://www.w3.org/1999/xhtml' && computed.textShadow && computed.textShadow !== 'none' && [...source.childNodes].some(node => node.nodeType === 3 && node.textContent)) initialTextOwners.set(source, textOwnerSnapshot(source));
    const pseudos = new Map<string, CSSStyleDeclaration>();
    if (capturePseudo) for (const pseudo of ['::before', '::after']) {
      const livePseudo = view.getComputedStyle(source, pseudo); pseudos.set(pseudo, copyComputed(livePseudo));
    }
    if (shadowOriginals.has(source) && [...pseudos.values()].some(style => { const content = style.getPropertyValue('content'); return content && content !== 'normal' && content !== 'none'; })) throw new Error('Cannot capture generated content inside a shadow renderer.');
    if (!options.resolveGeneratedText) for (const pseudo of ['::before', '::after']) { const content = pseudos.get(pseudo)?.getPropertyValue('content'); if (content && hasUnresolvedGeneratedContent(content)) unresolvedPseudo = true; }
    if ((source.localName === 'input' || source.localName === 'textarea') && source.hasAttribute('placeholder')) pseudos.set('::placeholder', copyComputed(view.getComputedStyle(source, '::placeholder')));
    if (computed.display.split(/\s+/).includes('list-item')) pseudos.set('::marker', copyComputed(view.getComputedStyle(source, '::marker')));
    pseudoStyles.set(source, pseudos);
    const style = (copy as HTMLElement | SVGElement).style;
    if (style) {
      style.removeProperty('-webkit-border-image'); const declarations: WorkflowStyleDeclaration[] = [];
      for (let property = 0; property < computed.length; property++) {
        const name = computed.item(property);
        const value = computed.getPropertyValue(name);
        if (name === 'content' && source.namespaceURI === 'http://www.w3.org/1999/xhtml' && computed.display !== 'contents' && isUnsupportedCssContentImage(value)) throw new Error('Cannot capture this CSS content image in the workflow scene.');
        if (name === 'background-image') { if (value && value !== 'none') backgrounds.set(copy, value); continue; }
        const contentImage = name === 'content' && source.namespaceURI === 'http://www.w3.org/1999/xhtml' && computed.display !== 'contents' && isCssContentImage(value);
        if (contentImage && shadowOriginals.has(source) && source.childNodes.length && (options.prepareClone || options.prepareMeasuredClone)) throw new Error('Cannot capture a CSS-replaced shadow element with descendants and projection callbacks.');
        if ((name === 'mask-image' || name === 'border-image-source' || (name === 'content' && source.localName === 'img') || contentImage) && value && value !== 'none' && value !== 'normal') {
          const properties = cssResourceStyles.get(copy) ?? new Map<string, string | undefined>(); properties.set(name, undefined); cssResourceStyles.set(copy, properties);
        }
        if (value) declarations.push([name, value, shadowOriginals.has(source) || (name === 'content' && source.localName === 'img') || contentImage ? 'important' : computed.getPropertyPriority(name)]);
      }
      setWorkflowStyleDeclarations(style, declarations);
    }
  }
  // Flattening shadow roots merges their ID namespaces. Rewrite local gradient
  // and use references against each source element's actual DOM root first.
  const shadowGradientIds = new Map<string, Element>();
  const shadowUseIds = new Map<string, Element>();
  const shadowSvgSources = [...shadowOriginals].filter(source => source.namespaceURI === 'http://www.w3.org/2000/svg' && source.localName === 'svg');
  const usedIds = new Set(shadowSvgSources.length ? [...doc.querySelectorAll('[id]'), ...copies.filter(element => element.id)].map(element => element.id) : []);
  const idsByRoot = new Map<Node, Map<string, Element[]>>();
  let shadowIdSequence = 0;
  const mapped = new Map<Element, string>();
  const nextGradient = new Map<Element, Element>();
  const useDependencies = new Map<Element, Element[]>();
  for (const svg of shadowSvgSources) {
    const root = svg.getRootNode(); let index = idsByRoot.get(root);
    if (!index) {
      index = new Map();
      for (const element of (root as Document | ShadowRoot).querySelectorAll('[id]')) { const items = index.get(element.id) ?? []; items.push(element); index.set(element.id, items); usedIds.add(element.id); }
      idsByRoot.set(root, index);
    }
    for (const gradient of svg.querySelectorAll('linearGradient[id],radialGradient[id]')) {
      const entries = index.get(gradient.id) ?? [];
      if (entries.length !== 1 || entries[0] !== gradient) throw new Error('Cannot preserve ambiguous shadow SVG gradient ID.');
      let id: string; do { id = `workflow-shadow-gradient-${++shadowIdSequence}`; } while (usedIds.has(id));
      usedIds.add(id); mapped.set(gradient, id); shadowGradientIds.set(id, gradient);
      copyForOriginal.get(gradient)!.id = id;
    }
    for (const definition of svg.querySelectorAll('defs [id]')) {
      if (mapped.has(definition)) continue;
      const entries = index.get(definition.id) ?? [];
      if (entries.length !== 1 || entries[0] !== definition) throw new Error('Cannot preserve ambiguous shadow SVG definition ID.');
      let id: string; do { id = `workflow-shadow-definition-${++shadowIdSequence}`; } while (usedIds.has(id));
      usedIds.add(id); mapped.set(definition, id); shadowUseIds.set(id, definition);
      copyForOriginal.get(definition)!.id = id;
    }
  }
  // Resolve external gradient closures once per source root into detached
  // holders. The holder is added only to the snapshot, never to the host DOM.
  const externalGradientRoots = new Map<Node, Set<string>>();
  const externalUseRoots = new Map<Node, Set<string>>();
  const requestExternalGradient = (root: Node, id: string) => {
    const entries = idsByRoot.get(root)?.get(id) ?? [];
    if (entries.length !== 1 || mapped.has(entries[0]!)) return;
    const pending = externalGradientRoots.get(root) ?? new Set<string>(); pending.add(id); externalGradientRoots.set(root, pending);
  };
  for (const svg of shadowSvgSources) {
    const root = svg.getRootNode();
    for (const source of [svg, ...svg.querySelectorAll('*')]) {
      const copy = copyForOriginal.get(source)!;
      for (const property of ['fill', 'stroke']) for (const value of [copy.getAttribute(property), (copy as SVGElement).style.getPropertyValue(property)]) {
        if (value && /url\s*\(/i.test(value)) { const reference = parseWorkflowSvgPaintReference(property, value); if (reference) requestExternalGradient(root, reference.id); }
      }
      if (['linearGradient', 'radialGradient'].includes(source.localName)) for (const href of [source.getAttribute('href'), source.getAttributeNS('http://www.w3.org/1999/xlink', 'href')]) {
        if (!href?.startsWith('#')) continue;
        try { requestExternalGradient(root, decodeURIComponent(href.slice(1))); } catch { throw new Error('Invalid shadow SVG gradient reference.'); }
      }
      if (source.localName === 'use') for (const href of [source.getAttribute('href'), source.getAttributeNS('http://www.w3.org/1999/xlink', 'href')]) {
        if (!href?.startsWith('#')) continue;
        let id: string; try { id = decodeURIComponent(href.slice(1)); } catch { throw new Error('Invalid shadow SVG use reference.'); }
        const entries = idsByRoot.get(root)?.get(id) ?? [];
        if (entries.length !== 1 || mapped.has(entries[0]!)) continue;
        const pending = externalUseRoots.get(root) ?? new Set<string>(); pending.add(id); externalUseRoots.set(root, pending);
      }
    }
  }
  const shadowExternalHolders: Element[] = [];
  const shadowExternalUseCss: WorkflowSvgUseCssSnapshot[] = [];
  for (const [root, requested] of externalGradientRoots) {
    const holder = targetDocument.createElementNS('http://www.w3.org/2000/svg', 'svg');
    holder.setAttribute('width', '0'); holder.setAttribute('height', '0'); holder.setAttribute('aria-hidden', 'true');
    const defs = targetDocument.createElementNS('http://www.w3.org/2000/svg', 'defs'); holder.append(defs);
    cloneWorkflowSvgDefinitions(root as Document | ShadowRoot, defs, [...requested].map(id => ({ id, kind: 'paint', required: true })));
    const index = idsByRoot.get(root)!;
    const gradients = [...defs.querySelectorAll('linearGradient,radialGradient')];
    if ([...defs.querySelectorAll('*')].some(element => !['linearGradient', 'radialGradient', 'stop'].includes(element.localName))) throw new Error('Cannot preserve this external shadow SVG gradient.');
    for (const gradient of gradients) {
      const key = gradient.id; const entries = index.get(key) ?? []; const source = entries.length === 1 ? entries[0] : undefined;
      if (!key || !source || mapped.has(source)) throw new Error('Cannot preserve overlapping shadow SVG gradient definitions.');
      let id: string; do { id = `workflow-shadow-gradient-${++shadowIdSequence}`; } while (usedIds.has(id));
      usedIds.add(id); mapped.set(source, id); shadowGradientIds.set(id, source); originalForCopy.set(gradient, source); gradient.id = id;
    }
    for (const gradient of gradients) for (const namespace of [null, 'http://www.w3.org/1999/xlink'] as const) {
      const href = namespace ? gradient.getAttributeNS(namespace, 'href') : gradient.getAttribute('href');
      if (href === null) continue;
      let key: string; try { key = href.startsWith('#') ? decodeURIComponent(href.slice(1)) : ''; } catch { key = ''; }
      const entries = index.get(key) ?? []; const id = entries.length === 1 ? mapped.get(entries[0]!) : undefined;
      if (!id || !shadowGradientIds.has(id)) throw new Error('Cannot preserve an external shadow SVG gradient reference.');
      if (namespace) gradient.setAttributeNS(namespace, 'xlink:href', `#${id}`); else gradient.setAttribute('href', `#${id}`);
    }
    clone.append(holder); shadowExternalHolders.push(holder);
  }
  for (const [root, requested] of externalUseRoots) {
    const holder = targetDocument.createElementNS('http://www.w3.org/2000/svg', 'svg');
    holder.setAttribute('width', '0'); holder.setAttribute('height', '0'); holder.setAttribute('aria-hidden', 'true');
    const defs = targetDocument.createElementNS('http://www.w3.org/2000/svg', 'defs'); holder.append(defs);
    const css = snapshotWorkflowSvgUseCss(root as Document | ShadowRoot);
    if (!css) throw new Error('Cannot inspect styles for external shadow SVG use.');
    try { cloneWorkflowUseDefinitions(root as Document | ShadowRoot, defs, [...requested], { declarative: true, styled: css.matched }); }
    catch (error) { if (error instanceof WorkflowDeclarativeUseUnsupportedError) throw new Error('Cannot preserve styled external shadow SVG use.', { cause: error }); throw error; }
    shadowExternalUseCss.push(css);
    const index = idsByRoot.get(root)!;
    const elements = [...defs.querySelectorAll('*')];
    const supported = new Set(['g', 'path', 'rect', 'circle', 'ellipse', 'line', 'polyline', 'polygon']);
    if (elements.some(element => !supported.has(element.localName) || [...element.attributes].some(attribute => /url\s*\(/i.test(attribute.value)))) throw new Error('Cannot preserve this external shadow SVG use definition.');
    for (const element of elements) {
      const key = element.id; if (!key) continue;
      const entries = index.get(key) ?? []; const source = entries.length === 1 ? entries[0] : undefined;
      if (!source || mapped.has(source)) throw new Error('Cannot preserve overlapping shadow SVG use definitions.');
      let id: string; do { id = `workflow-shadow-definition-${++shadowIdSequence}`; } while (usedIds.has(id));
      usedIds.add(id); mapped.set(source, id); shadowUseIds.set(id, source); originalForCopy.set(element, source); element.id = id;
    }
    clone.append(holder); shadowExternalHolders.push(holder);
  }
  for (const svg of shadowSvgSources) {
    const index = idsByRoot.get(svg.getRootNode())!;
    for (const gradient of svg.querySelectorAll('linearGradient,radialGradient')) {
      const copy = copyForOriginal.get(gradient)!;
      for (const namespace of [null, 'http://www.w3.org/1999/xlink'] as const) {
        const href = namespace ? gradient.getAttributeNS(namespace, 'href') : gradient.getAttribute('href');
        if (href === null) continue;
        let key: string;
        try { key = href.startsWith('#') ? decodeURIComponent(href.slice(1)) : ''; } catch { key = ''; }
        const entries = index.get(key) ?? []; const target = entries.length === 1 ? entries[0] : undefined;
        const id = target && mapped.get(target);
        if (!key || /[\u0000-\u001f\u007f]/.test(key) || !target || !id || !shadowGradientIds.has(id)) throw new Error('Cannot preserve a shadow SVG gradient inheritance reference.');
        if (namespace) copy.setAttributeNS(namespace, 'xlink:href', `#${id}`); else copy.setAttribute('href', `#${id}`);
        // SVG2 href takes precedence over xlink:href when both are present.
        if (!namespace || !gradient.hasAttribute('href')) nextGradient.set(gradient, target);
      }
    }
    const definitionOwner = new WeakMap<Element, Element>();
    for (const source of svg.querySelectorAll('*')) {
      const parent = source.parentElement && definitionOwner.get(source.parentElement);
      if (mapped.has(source) && shadowUseIds.has(mapped.get(source)!)) {
        if (parent) { const targets = useDependencies.get(parent) ?? []; targets.push(source); useDependencies.set(parent, targets); }
        definitionOwner.set(source, source);
      } else if (parent) definitionOwner.set(source, parent);
    }
    for (const use of svg.querySelectorAll('use')) {
      const copy = copyForOriginal.get(use)!;
      let effectiveTarget: Element | undefined;
      for (const namespace of [null, 'http://www.w3.org/1999/xlink'] as const) {
        const href = namespace ? use.getAttributeNS(namespace, 'href') : use.getAttribute('href');
        if (href === null) continue;
        let key: string;
        try { key = href.startsWith('#') ? decodeURIComponent(href.slice(1)) : ''; } catch { key = ''; }
        const entries = index.get(key) ?? []; const target = entries.length === 1 ? entries[0] : undefined;
        const id = target && mapped.get(target);
        if (!key || /[\u0000-\u001f\u007f]/.test(key) || !target || !id || !shadowUseIds.has(id)) throw new Error('Cannot preserve a shadow SVG use reference.');
        if (namespace) copy.setAttributeNS(namespace, 'xlink:href', `#${id}`); else copy.setAttribute('href', `#${id}`);
        if (!namespace || !use.hasAttribute('href')) effectiveTarget = target;
      }
      if (effectiveTarget) {
        const owner = definitionOwner.get(use);
        if (owner) { const targets = useDependencies.get(owner) ?? []; targets.push(effectiveTarget); useDependencies.set(owner, targets); }
        assertWorkflowUsePaintCompatible(use, effectiveTarget);
        const useStyle = view.getComputedStyle(use); const targetStyle = view.getComputedStyle(effectiveTarget);
        for (const property of ['visibility', 'paint-order', 'shape-rendering', 'color-interpolation', 'color-interpolation-filters', 'clip-rule']) {
          if (useStyle.getPropertyValue(property) !== targetStyle.getPropertyValue(property)) throw new Error('Cannot safely preserve inherited SVG use styling.');
        }
      }
    }
    for (const source of [svg, ...svg.querySelectorAll('*')]) {
      const copy = copyForOriginal.get(source)!;
      for (const property of ['fill', 'stroke']) {
        const rewrite = (value: string) => {
          if (!/url\s*\(/i.test(value)) return value;
          const reference = parseWorkflowSvgPaintReference(property, value);
          const entries = reference ? index!.get(reference.id) ?? [] : [];
          const id = entries.length === 1 ? mapped.get(entries[0]!) : undefined;
          if (!id || !shadowGradientIds.has(id)) throw new Error('Cannot preserve a shadow SVG gradient reference.');
          return value.replace(/^url\(\s*(?:"#[^"\\]*"|'#[^'\\]*'|#[^\s)'"\\]+)\s*\)/i, `url("#${id}")`);
        };
        const attribute = copy.getAttribute(property); if (attribute !== null) copy.setAttribute(property, rewrite(attribute));
        const style = (copy as SVGElement).style; const value = style.getPropertyValue(property);
        if (value) style.setProperty(property, rewrite(value), style.getPropertyPriority(property));
      }
    }
  }
  const visited = new Set<Element>();
  for (const gradient of nextGradient.keys()) {
    const chain = new Set<Element>(); let current: Element | undefined = gradient;
    while (current && !visited.has(current)) {
      if (chain.has(current)) throw new Error('Cannot preserve cyclic shadow SVG gradient inheritance.');
      chain.add(current); current = nextGradient.get(current);
    }
    for (const item of chain) visited.add(item);
  }
  const completeUses = new Set<Element>();
  for (const root of useDependencies.keys()) {
    if (completeUses.has(root)) continue;
    const active = new Set<Element>([root]);
    const stack = [{ node: root, next: 0 }];
    while (stack.length) {
      const frame = stack[stack.length - 1]!; const target = useDependencies.get(frame.node)?.[frame.next++];
      if (!target) { completeUses.add(frame.node); active.delete(frame.node); stack.pop(); continue; }
      if (active.has(target)) throw new Error('Cannot preserve cyclic shadow SVG use references.');
      if (!completeUses.has(target)) { active.add(target); stack.push({ node: target, next: 0 }); }
    }
  }
  // Without projection callbacks, descendants of an active replacement cannot
  // be made visible in the detached snapshot. Record their owner in DOM order.
  const shadowSuppressed = new Map<Element, Element>();
  const shadowReplacements = new Set<Element>();
  if (hasShadow && !options.prepareClone && !options.prepareMeasuredClone) {
    const replacementForDescendants = new WeakMap<Element, Element>();
    for (const source of originals) {
      const copy = copyForOriginal.get(source); if (!copy) continue;
      const owner = copy.parentElement && replacementForDescendants.get(copy.parentElement);
      const rectCount = shadowOriginals.has(source) ? source.getClientRects().length : 0;
      if (owner && shadowOriginals.has(source) && !rectCount) shadowSuppressed.set(source, owner);
      const style = elementStyles.get(source);
      if (shadowOriginals.has(source) && style && style.display !== 'contents' && isCssContentImage(style.content) && rectCount) {
        shadowReplacements.add(source); replacementForDescendants.set(copy, source);
      } else if (owner) replacementForDescendants.set(copy, owner);
    }
  }
  const shadowGeometry = new Map<Element, { rect: number[]; text: number[][][]; host: boolean; box: boolean }>();
  if (hasShadow) {
    const scale = workflowScrollScreenScale(scene, elementStyles.get(scene)!, view);
    if (scale !== 1) throw new Error('Cannot verify shadow renderer geometry with this scene transform.');
    const origin = scene.getBoundingClientRect();
    const measure = (rect: DOMRect) => [rect.left - origin.left, rect.top - origin.top, rect.width, rect.height];
    for (const source of new Set([...shadowHosts, ...shadowOriginals])) {
      if (shadowSuppressed.has(source)) continue;
      if (hiddenShadowImages.get(copyForOriginal.get(source) as HTMLElement) === 'display') continue;
      if (source.namespaceURI === 'http://www.w3.org/2000/svg' && source.closest('defs')) continue;
      const host = shadowHosts.has(source);
      const box = elementStyles.get(source)?.display !== 'contents';
      const text = host || shadowReplacements.has(source) ? [] : [...(slottedNodes.get(source) ?? source.childNodes)].filter(node => node.nodeType === 3).map(node => { const range = doc.createRange(); range.selectNode(node); const rects = [...range.getClientRects()].map(measure); range.detach(); return rects; });
      shadowGeometry.set(source, { rect: box ? measure(source.getBoundingClientRect()) : [0, 0, 0, 0], text, host, box });
    }
  }
  if (hasSourceScroll) {
    const scale = workflowScrollScreenScale(scene, elementStyles.get(scene)!, view);
    if (scale === undefined) throw new Error('Cannot preserve scrolled workflow scene with this screen transform.');
    const binaryScale = isBinaryPowerOfTwo(scale);
    const origin = binaryScale ? undefined : scene.getBoundingClientRect();
    for (const source of originals) {
      const rect = source.getBoundingClientRect();
      if (binaryScale) sourceRects.set(source, { left: rect.left / scale, top: rect.top / scale, width: rect.width / scale, height: rect.height / scale });
      else {
        const dx = subtractScrollCoordinateExactly(rect.left, origin!.left), dy = subtractScrollCoordinateExactly(rect.top, origin!.top);
        const left = dx === undefined ? undefined : divideScrollCoordinateExactly(dx, scale), top = dy === undefined ? undefined : divideScrollCoordinateExactly(dy, scale);
        const width = divideScrollCoordinateExactly(rect.width, scale), height = divideScrollCoordinateExactly(rect.height, scale);
        if (left === undefined || top === undefined || width === undefined || height === undefined) throw new Error('Cannot preserve scrolled workflow scene with this screen transform.');
        sourceRects.set(source, { left, top, width, height });
      }
    }
  }
  const markerStyleNames = new Set<string>();
  for (const source of originals) {
    const style = elementStyles.get(source)!; const marker = pseudoStyles.get(source)?.get('::marker');
    if (marker && marker.visibility !== 'hidden' && marker.getPropertyValue('content') === 'normal' && style.listStyleType !== 'none' && /^[A-Za-z_][A-Za-z0-9_-]*$/.test(style.listStyleType)) markerStyleNames.add(style.listStyleType);
  }
  const markerCounterStyles = snapshotMarkerCounterStyles(scene, markerStyleNames, signal);
  let automaticCounters: WorkflowCounterSnapshot | undefined; let counterFailure: unknown;
  if (unresolvedPseudo) try { automaticCounters = snapshotWorkflowCounters(scene, signal); } catch (error) { signal?.throwIfAborted(); counterFailure = error; }
  // The source counter values were captured before either clone callback. A
  // callback is safe only if it preserves the list-counter event stream.
  const usesAutomaticListCounters = !options.resolveGeneratedText && !!automaticCounters && originals.some(element => automaticCounters!.usesListItem(element, '::before') || automaticCounters!.usesListItem(element, '::after'));
  const counterProperties = ['display', 'visibility', 'content-visibility', 'contain', 'counter-reset', 'counter-increment', 'counter-set'] as const;
  const referencesListItem = (style: CSSStyleDeclaration | undefined) => !!style && ['counter-reset', 'counter-increment', 'counter-set', 'content'].some(property => /(?:^|[^a-zA-Z0-9_-])list-item(?:$|[^a-zA-Z0-9_-])/.test(style.getPropertyValue(property)));
  const sensitiveSources = usesAutomaticListCounters ? originals.filter(element => elementStyles.get(element)?.display.split(/\s+/).includes('list-item') || referencesListItem(elementStyles.get(element)) || [...(pseudoStyles.get(element)?.values() ?? [])].some(referencesListItem)) : [];
  const sensitiveSet = new Set(sensitiveSources);
  // Attribute selectors from a stylesheet could change pseudo counter behavior.
  // Snapshot clone attributes after normal computed-style copying and compare
  // them after callbacks; the inline style declaration is checked separately.
  const publicAttributes = (element: Element) => new Map([...element.attributes].filter(attribute => attribute.name !== 'style' && !attribute.name.startsWith('data-workflow-snapshot-') && attribute.name !== 'data-workflow-svg-marker').map(attribute => [JSON.stringify([attribute.namespaceURI, attribute.name]), attribute.value]));
  const baselineAttributes = usesAutomaticListCounters ? new Map(copies.map(element => [element, publicAttributes(element)])) : new Map<Element, Map<string, string>>();
  const sameAttributes = (element: Element) => { const expected = baselineAttributes.get(element); const actual = publicAttributes(element); return !!expected && expected.size === actual.size && [...actual].every(([key, value]) => expected.get(key) === value); };
  let generatedSceneStyle: Element | undefined; let generatedSceneStyleText: string | undefined;
  const verifyListCounterClone = (internal: ReadonlySet<Element> = new Set()) => {
    if (!usesAutomaticListCounters) return;
    // User-supplied fontCss may contain arbitrary selectors, not just font faces.
    if (options.fontCss !== undefined || (generatedSceneStyle && (!clone.contains(generatedSceneStyle) || generatedSceneStyle.textContent !== generatedSceneStyleText))) throw new Error('Cannot automatically preserve a list counter when clone context changes.');
    const retained: Element[] = [];
    for (const element of [clone, ...clone.querySelectorAll('*')]) {
      signal?.throwIfAborted();
      if (internal.has(element) || element === generatedSceneStyle) continue;
      const source = originalForCopy.get(element);
      if (!source || element.localName === 'style' || (element.localName === 'link' && element.getAttribute('rel')?.toLowerCase().split(/\s+/).includes('stylesheet'))) throw new Error('Cannot automatically preserve a list counter when clone context changes.');
      if (element !== clone && originalForCopy.get(element.parentElement!) !== sourceParents.get(source)) throw new Error('Cannot automatically preserve a list counter when clone context changes.');
      if (!sameAttributes(element)) throw new Error('Cannot automatically preserve a list counter when clone context changes.');
      const expected = elementStyles.get(source); const actual = (element as HTMLElement | SVGElement).style;
      if (!expected || !actual || counterProperties.some(property => expected.getPropertyValue(property) !== actual.getPropertyValue(property))) throw new Error('Cannot automatically preserve a list counter when clone context changes.');
      if (['start', 'reversed', 'value', 'type'].some(name => sourceListAttributes.get(source)?.[name as 'start' | 'reversed' | 'value' | 'type'] !== element.getAttribute(name))) throw new Error('Cannot automatically preserve a list counter when clone context changes.');
      if (sensitiveSet.has(source)) retained.push(source);
    }
    if (retained.length !== sensitiveSources.length || retained.some((source, index) => source !== sensitiveSources[index])) throw new Error('Cannot automatically preserve a list counter when clone context changes.');
  };
  const shadowSvgRoots = [...[...shadowOriginals].filter(source => source.namespaceURI === 'http://www.w3.org/2000/svg' && source.localName === 'svg').map(source => copyForOriginal.get(source)!), ...shadowExternalHolders];
  const shadowSvgSnapshots = shadowSvgRoots.map(root => root.cloneNode(true));
  const verifyShadowSvg = () => { if (shadowSvgRoots.some((root, index) => !clone.contains(root) || !root.isEqualNode(shadowSvgSnapshots[index]!))) throw new Error('Shadow SVG changed during scene capture.'); };
  // Prepare the styled clone before resolving embedded resources, so removed controls cannot block export.
  options.prepareClone?.(clone);
  verifyShadowSvg();
  if (hasShadow && clone.querySelector('style,link[rel~="stylesheet" i]')) throw new Error('Cannot preserve shadow renderer style isolation after clone projection.');
  if (options.prepareClone) verifyListCounterClone();
  // A host may add styled content in prepareClone. Include its image-bearing
  // styles before taking the SVG integrity snapshot as well.
  for (const element of [clone, ...clone.querySelectorAll('*')]) {
    const style = (element as HTMLElement | SVGElement).style;
    if (!style) continue;
    normalizeWorkflowVendorBorderImage(style, targetDocument);
    if (element.namespaceURI === 'http://www.w3.org/1999/xhtml' && style.display !== 'contents' && isUnsupportedCssContentImage(style.getPropertyValue('content'))) throw new Error('Cannot capture this CSS content image in the workflow scene.');
    for (const name of element.namespaceURI === 'http://www.w3.org/1999/xhtml' && (element.localName === 'img' || (style.display !== 'contents' && isCssContentImage(style.getPropertyValue('content')))) ? ['mask-image', 'border-image-source', 'content'] : ['mask-image', 'border-image-source']) {
      const value = style.getPropertyValue(name);
      if (value && value !== 'none' && value !== 'normal') { const properties = cssResourceStyles.get(element) ?? new Map<string, string | undefined>(); if (!properties.has(name)) properties.set(name, undefined); cssResourceStyles.set(element, properties); }
    }
  }
  // Inline external-to-scene, same-tree SVG <use> dependencies. The source
  // tree and clone IDs are indexed once, not searched once per use element.
  let declarativeSvgUse = false; let declarativeUseCss: WorkflowSvgUseCssSnapshot | undefined;
  const useElements = [...clone.querySelectorAll('svg use')];
  if (useElements.length) {
    const tree = scene.getRootNode() as Document | ShadowRoot;
    const sourceIds = new Map<string, Element[]>();
    for (const element of tree.querySelectorAll('[id]')) { const entries = sourceIds.get(element.id) ?? []; entries.push(element); sourceIds.set(element.id, entries); }
    for (const [id, source] of shadowUseIds) sourceIds.set(id, [source]);
    const cloneIds = new Map<string, Element[]>();
    for (const element of [clone, ...clone.querySelectorAll('[id]')]) { if (!element.id) continue; const entries = cloneIds.get(element.id) ?? []; entries.push(element); cloneIds.set(element.id, entries); }
    const missing = new Set<string>(); const usePairs: [Element, Element][] = [];
    for (const use of useElements) {
      const reference = use.getAttribute('href') ?? use.getAttributeNS('http://www.w3.org/1999/xlink', 'href');
      if (!reference) continue;
      if (!reference.startsWith('#')) throw new Error('Cannot capture an external SVG use reference.');
      let id: string; try { id = decodeURIComponent(reference.slice(1)); } catch { throw new Error('Invalid SVG use reference.'); }
      if (!id || /[\u0000-\u001f\u007f]/.test(id)) throw new Error('Invalid SVG use reference.');
      const originalsWithId = sourceIds.get(id) ?? []; const copiesWithId = cloneIds.get(id) ?? [];
      if (originalsWithId.length !== 1 || copiesWithId.length > 1) throw new Error(`Missing or ambiguous SVG use definition: ${JSON.stringify(id)}.`);
      if (copiesWithId.length) { if (originalForCopy.get(copiesWithId[0]!) !== originalsWithId[0]) throw new Error(`SVG use ID collision: ${JSON.stringify(id)}.`); continue; }
      const originalUse = originalForCopy.get(use); const definition = originalsWithId[0]!;
      if (!originalUse || definition.namespaceURI !== 'http://www.w3.org/2000/svg') throw new Error('Cannot capture a non-SVG use definition.');
      // Marker cloning freezes computed paint. If the <use> would supply a
      // different inherited value, copying those paints would change the icon.
      usePairs.push([originalUse, definition]);
      missing.add(id);
    }
    if (missing.size) {
      const holder = targetDocument.createElementNS('http://www.w3.org/2000/svg', 'svg'); holder.setAttribute('width', '0'); holder.setAttribute('height', '0'); holder.setAttribute('aria-hidden', 'true'); holder.setAttribute('data-workflow-use-definitions', '');
      const defs = targetDocument.createElementNS('http://www.w3.org/2000/svg', 'defs'); holder.append(defs); clone.append(holder);
      const css = options.fontCss === undefined && !clone.querySelector('style, link[rel~="stylesheet" i]') ? snapshotWorkflowSvgUseCss(tree) : undefined;
      if (css) {
        try { cloneWorkflowUseDefinitions(tree, defs, [...missing], { declarative: true, styled: css.matched }); declarativeSvgUse = true; declarativeUseCss = css; }
        catch (error) { if (!(error instanceof WorkflowDeclarativeUseUnsupportedError)) throw error; }
      }
      if (!declarativeSvgUse) { for (const [use, definition] of usePairs) assertWorkflowUsePaintCompatible(use, definition); cloneWorkflowUseDefinitions(tree, defs, [...missing]); }
    }
  }
  // Collect all scene paint references together so each source definition is indexed once.
  const svgProperties = ['fill', 'stroke', 'filter', 'clip-path', 'mask', 'marker-start', 'marker-mid', 'marker-end'] as const;
  const paintRoots: { id: string; kind: WorkflowSvgDependencyKind; required: boolean }[] = [];
  for (const element of clone.querySelectorAll('svg, svg *')) for (const property of svgProperties) {
    const value = (element as SVGElement).style?.getPropertyValue(property) || element.getAttribute(property) || '';
    const reference = parseWorkflowSvgPaintReference(property, value); if (reference) paintRoots.push(reference);
  }
  if (paintRoots.length) {
    const tree = scene.getRootNode() as Document | ShadowRoot;
    const sourceIds = new Map<string, Element[]>(); const cloneIds = new Map<string, Element[]>();
    for (const element of tree.querySelectorAll('[id]')) { const entries = sourceIds.get(element.id) ?? []; entries.push(element); sourceIds.set(element.id, entries); }
    for (const [id, source] of shadowGradientIds) sourceIds.set(id, [source]);
    for (const element of [clone, ...clone.querySelectorAll('[id]')]) if (element.id) { const entries = cloneIds.get(element.id) ?? []; entries.push(element); cloneIds.set(element.id, entries); }
    const missing = paintRoots.filter(reference => {
      const source = sourceIds.get(reference.id) ?? []; const copies = cloneIds.get(reference.id) ?? [];
      if (copies.length > 1) throw new Error(`Ambiguous SVG definition: ${JSON.stringify(reference.id)}.`);
      if (copies.length) {
        // prepareClone may deliberately provide a self-contained definition,
        // including a host marker snapshot replacing an external definition.
        // Original clone nodes must still resolve to their original source.
        const original = originalForCopy.get(copies[0]!);
        if (original && (source.length !== 1 || source[0] !== original)) throw new Error(`SVG definition ID collision: ${JSON.stringify(reference.id)}.`);
        return false;
      }
      if (source.length > 1) throw new Error(`Ambiguous SVG definition: ${JSON.stringify(reference.id)}.`);
      if (!source.length) { if (reference.required) throw new Error(`Missing SVG definition: ${JSON.stringify(reference.id)}.`); return false; }
      return true;
    });
    if (missing.length) {
      const holder = targetDocument.createElementNS('http://www.w3.org/2000/svg', 'svg'); holder.setAttribute('width', '0'); holder.setAttribute('height', '0'); holder.setAttribute('aria-hidden', 'true');
      const defs = targetDocument.createElementNS('http://www.w3.org/2000/svg', 'defs'); holder.append(defs); clone.append(holder);
      cloneWorkflowSvgDefinitions(tree, defs, missing);
    }
  }
  const managedUseImages = new Map<Element, string | undefined>(); const managedUseBackgrounds = new Map<Element, string | undefined>();
  for (let index = 0; index < originals.length; index++) { const source = originals[index]!; const copy = copies[index]!; if (source.namespaceURI === 'http://www.w3.org/2000/svg' && source.localName === 'image' && imageSource.get(source)) managedUseImages.set(copy, undefined); if (backgrounds.has(copy)) managedUseBackgrounds.set(copy, undefined); }
  const verifySvgUseClone = snapshotWorkflowSvgUseCloneIntegrity(clone, { images: managedUseImages, backgrounds: managedUseBackgrounds, styles: cssResourceStyles });
  // Capture pixel-backed elements before the first font await, so their frames
  // match the synchronously captured form state. Defer failures
  // until their retained, visible element is processed, matching filtering rules.
  const bitmaps = new WeakMap<Element, { data?: string; error?: unknown }>();
  const bitmapHidden = new WeakSet<Element>();
  for (let i = 0; i < originals.length; i++) {
    signal?.throwIfAborted();
    const source = originals[i]!; const copy = copies[i]!;
    if (copy !== clone && !clone.contains(copy)) continue;
    const style = (copy as HTMLElement | SVGElement).style;
    if ((copy.parentElement && bitmapHidden.has(copy.parentElement)) || style?.display === 'none' || style?.opacity === '0' || style?.getPropertyValue('content-visibility') === 'hidden') { bitmapHidden.add(copy); continue; }
    if (style?.visibility === 'hidden' || style?.visibility === 'collapse') continue;
    if (source.localName !== 'canvas' && (source.localName !== 'video' || options.resolveMediaSnapshot)) continue;
    try {
      if (source.localName === 'canvas' && source.namespaceURI === 'http://www.w3.org/1999/xhtml') {
        const canvas = source as HTMLCanvasElement;
        const data = canvas.width === 0 || canvas.height === 0 ? 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYGBgAAAABQABpfZFQAAAAABJRU5ErkJggg==' : canvas.toDataURL('image/png');
        if (!data.startsWith('data:image/png')) throw new Error('Canvas returned invalid image data.');
        bitmaps.set(source, { data });
      } else if (source.localName === 'video') {
        const video = source as HTMLVideoElement;
        if (video.readyState >= 2 && video.videoWidth > 0 && video.videoHeight > 0 && !video.controls) {
          const bitmap = doc.createElement('canvas'); bitmap.width = video.videoWidth; bitmap.height = video.videoHeight;
          try { const context = bitmap.getContext('2d'); if (!context) throw new Error('Canvas is unavailable.'); context.drawImage(video, 0, 0); bitmaps.set(source, { data: bitmap.toDataURL('image/png') }); }
          finally { bitmap.width = bitmap.height = 0; }
        }
      }
    } catch (error) { bitmaps.set(source, { error }); }
  }
  if (fontCss) {
    await resolveWorkflowCssImages(fontCss, doc.baseURI, undefined, signal);
    signal?.throwIfAborted(); if (!scene.isConnected) throw new Error('Cannot capture an unmounted workflow scene.');
  } else if (automaticFaces?.faces.length) {
    automaticFonts = await embedWorkflowFontFaces(doc, automaticFaces, signal);
    fontCss = automaticFonts.css;
  }
  if (fontCss && sandbox) { const style = targetDocument.createElement('style'); style.textContent = fontCss; targetDocument.head.append(style); }
  // Extra stylesheets may change counter operations after the synchronous snapshot.
  const hasCloneStylesheet = !!clone.querySelector('style, link[rel~="stylesheet" i]');
  const markerGeometry = new WeakMap<Element, MarkerLinearTransform>();
  const geometryProperties = ['transform', 'translate', 'rotate', 'scale', 'perspective', 'offset-path', 'zoom'] as const;
  if (deferSvgMarkers) for (let i = 0; i < originals.length; i++) {
    const source = originals[i]!; const copy = copies[i]!;
    if (source === scene) {
      const originalStyle = elementStyles.get(source); const copyStyle = (copy as HTMLElement).style;
      const individual = originalStyle && parseMarkerIndividualTransform(originalStyle.getPropertyValue('translate'), originalStyle.getPropertyValue('rotate'), originalStyle.getPropertyValue('scale'));
      const safe = !hasCloneStylesheet && !!originalStyle && geometryProperties.filter(property => property !== 'transform').every(property => {
        const value = originalStyle.getPropertyValue(property);
        return value === copyStyle.getPropertyValue(property) && (property === 'zoom' ? !value || value === '1' || value === 'normal' : ['translate', 'rotate', 'scale'].includes(property) ? !!individual : !value || value === 'none');
      });
      if (safe && individual) markerGeometry.set(source, individual);
      continue;
    }
    const parent = sourceParents.get(source); const originalStyle = elementStyles.get(source); const copyStyle = (copy as HTMLElement | SVGElement).style;
    const parentTransform = parent ? markerGeometry.get(parent) : undefined;
    const rawLinear = originalStyle ? parseMarkerTransform(originalStyle.getPropertyValue('transform')) : null;
    const individual = originalStyle && parseMarkerIndividualTransform(originalStyle.getPropertyValue('translate'), originalStyle.getPropertyValue('rotate'), originalStyle.getPropertyValue('scale'));
    const linear = rawLinear && individual ? composeMarkerTransform(individual, rawLinear) : null;
    // SVG viewBox/viewport attributes have additional transforms not represented
    // by the HTML CSS matrix chain; do not infer their sampling density here.
    const valid = source.namespaceURI !== 'http://www.w3.org/2000/svg' && !!parent && !!parentTransform && !!linear && originalForCopy.get(copy.parentElement!) === parent && !!originalStyle && !!copyStyle && geometryProperties.every(property => {
      const value = originalStyle.getPropertyValue(property); const cloneValue = copyStyle.getPropertyValue(property);
      return value === cloneValue && (property === 'zoom' ? !value || value === '1' || value === 'normal' : ['transform', 'translate', 'rotate', 'scale'].includes(property) ? true : !value || value === 'none');
    });
    if (valid) { const combined = composeMarkerTransform(parentTransform!, linear!); if (combined) markerGeometry.set(source, combined); }
  }
  for (const script of clone.querySelectorAll('script')) script.remove();
  for (const element of [clone, ...clone.querySelectorAll('*')]) {
    element.removeAttribute('data-workflow-snapshot-before'); element.removeAttribute('data-workflow-snapshot-after'); element.removeAttribute('data-workflow-snapshot-passive'); element.removeAttribute('data-workflow-svg-marker');
    for (const attribute of [...element.attributes]) if (/^on/i.test(attribute.name)) element.removeAttribute(attribute.name);
  }
  for (const stylesheet of clone.querySelectorAll('style')) {
    const css = stylesheet.textContent ?? '';
    if (hasWorkflowCssImport(css)) throw new Error('Cannot embed an imported stylesheet in the workflow scene.');
    // A raw stylesheet can spell a function identifier with CSS escapes; a regex
    // for the literal text "url(" would miss a valid external image reference.
    images.push(async () => { stylesheet.textContent = await resolveWorkflowCssImages(css, baseUri, resolveImage, signal, cssImages); });
  }
  const hidden = new WeakSet<Element>();
  const pseudoRules: Promise<{ css: string; token: string; copy: Element; source: Element; pseudo: '::before' | '::after'; style: string; content: string; transformAttested?: boolean; computedTransform?: string }>[] = [];
  const passiveRules: Promise<string>[] = []; const passiveElements: Element[] = []; let pseudoSequence = 0;
  const processedResourceStyles = new Set<Element>();
  const markerBounds: PngBounds[] = [];
  const blankSelects: { select: Element; blank: HTMLOptionElement }[] = [];
  let indeterminateProjectionUnsafe: boolean | undefined;
  const clippedOutsideMarkers: Element[] = [];
  let svgMarkerSequence = 0;
  let rejectResource!: (error: unknown) => void;
  const resourceFailure = new Promise<never>((_resolve, reject) => { rejectResource = reject; });
  void resourceFailure.catch(() => {});
  const waitFor = <T>(pending: Promise<T>): Promise<T> => {
    const current = Promise.race([track(pending), resourceFailure]);
    return signal ? new Promise<T>((resolve, reject) => {
    const abort = () => { signal.removeEventListener('abort', abort); reject(signal.reason); };
    signal.addEventListener('abort', abort, { once: true }); if (signal.aborted) abort();
    current.then(resolve, reject).finally(() => signal.removeEventListener('abort', abort));
  }) : current;
  };
  // Some resources start while later elements still await host callbacks. Observe
  // them immediately, while retaining the original rejection for Promise.all.
  const observe = <T>(pending: Promise<T>): Promise<T> => {
    track(pending);
    void pending.catch(error => { rejectResource(error); options.onResourceFailure?.(error); });
    return pending;
  };
  // Fetch can succeed even when the original document's img-src policy blocks
  // the CSS image. Verify it can load in that document before embedding it.
  const contentImages = new Map<string, Promise<string>>();
  const contentPriorities = new WeakMap<Element, string>();
  const resolveContentImage = async (url: string, resourceSignal?: AbortSignal): Promise<string> => {
    const probe = new view.Image();
    probe.src = url;
    try { await waitFor(probe.decode()); }
    catch (error) {
      signal?.throwIfAborted();
      throw new Error('Cannot verify a CSS content image in the source document.', { cause: error });
    }
    return url.startsWith('data:') ? url : resolveImage(url, resourceSignal);
  };
  const pseudoTransforms = new WeakMap<Element, Map<string, string>>();
  if (options.resolvePseudoTransform && capturePseudo) {
    let cloneChanged = false;
    const cloneObserver = new targetDocument.defaultView!.MutationObserver(() => { cloneChanged = true; });
    cloneObserver.observe(clone, { subtree: true, childList: true, attributes: true, characterData: true });
    try {
      for (let i = 0; i < originals.length; i++) {
        const source = originals[i]!; const copy = copies[i]!;
        if (copy !== clone && !clone.contains(copy)) continue;
        for (const pseudo of ['::before', '::after'] as const) {
          const computed = pseudoStyles.get(source)!.get(pseudo)!; const content = computed.getPropertyValue('content');
          const transform = computed.getPropertyValue('transform');
          if (!content || content === 'none' || content === 'normal' || computed.display === 'none' || computed.visibility === 'hidden' || !transform || transform === 'none') continue;
          const value = await waitFor(Promise.resolve(options.resolvePseudoTransform(source, { pseudo, computedTransform: transform, signal })));
          signal?.throwIfAborted();
          if (sourceChanged || sourceObserver?.takeRecords().length) throw new Error('Pseudo transform resolver changed the source scene.');
          if (cloneChanged || cloneObserver.takeRecords().length) throw new Error('Pseudo transform resolver changed the measurement scene.');
          if (value === undefined) continue;
          if (typeof value !== 'string' || !value.trim()) throw new TypeError('Pseudo transform resolver must return valid CSS or undefined.');
          const probe = targetDocument.createElement('span').style; probe.setProperty('transform', value);
          if (!probe.getPropertyValue('transform') || /(?:url|attr|env)\s*\(/i.test(value)) throw new TypeError('Pseudo transform resolver must return valid CSS or undefined.');
          let transforms = pseudoTransforms.get(source); if (!transforms) { transforms = new Map(); pseudoTransforms.set(source, transforms); }
          transforms.set(pseudo, value);
        }
      }
    } finally { cloneObserver.disconnect(); }
  }
  const contentReplaced = new WeakSet<Element>();
  for (let i = 0; i < originals.length; i++) {
    const source = originals[i]!; const copy = copies[i]!;
    if (copy !== clone && !clone.contains(copy)) continue;
    const style = (copy as HTMLElement | SVGElement).style;
    if ((copy.parentElement && (hidden.has(copy.parentElement) || contentReplaced.has(copy.parentElement))) || style?.display === 'none' || style?.opacity === '0' || style?.getPropertyValue('content-visibility') === 'hidden') { hidden.add(copy); continue; }
    if (copy.namespaceURI === 'http://www.w3.org/1999/xhtml' && style?.display !== 'contents' && isCssContentImage(style?.getPropertyValue('content') ?? '')) contentReplaced.add(copy);
    if (style?.visibility === 'hidden' || style?.visibility === 'collapse') continue;
    signal?.throwIfAborted();
    // Serialized markup contains default form values; export the currently rendered state.
    if (source.localName === 'input' && source.namespaceURI === 'http://www.w3.org/1999/xhtml') {
      const state = formState.get(source)!;
      if (state.type === 'checkbox' || state.type === 'radio') {
        // The IDL-only indeterminate state is lost when foreignObject markup is
        // parsed. Custom controls with appearance:none paint from the captured
        // computed CSS, but native controls need the unavailable UA state.
        if (state.indeterminate) {
          indeterminateProjectionUnsafe ??= Boolean(options.prepareClone || options.prepareMeasuredClone || options.fontCss || clone.querySelector('style, link[rel~="stylesheet" i]'));
          if (elementStyles.get(source)?.getPropertyValue('appearance') !== 'none' || style?.getPropertyValue('appearance') !== 'none' || indeterminateProjectionUnsafe) throw new Error('Cannot capture an indeterminate form control in the workflow scene.');
        }
        copy.toggleAttribute('checked', !!state.checked);
      } else if (state.type === 'file') {
        if (state.fileCount) throw new Error('Cannot capture a populated file input in the workflow scene.');
      } else {
        copy.setAttribute('value', state.value ?? '');
      }
    } else if (source.localName === 'select' && source.namespaceURI === 'http://www.w3.org/1999/xhtml') {
      const state = formState.get(source)!;
      if (state.selectedIndex === -1 && !state.multiple && (state.size ?? 0) <= 1 && state.optionCount) {
        const appearance = elementStyles.get(source)?.getPropertyValue('appearance');
        if (appearance && appearance !== 'auto' && appearance !== 'none') throw new Error('Cannot preserve an unselected select with this style context in the workflow scene.');
        // HTML parsing otherwise selects the first option when no option has
        // selected. The appended hidden option preserves the blank native UI.
        const blank = targetDocument.createElementNS('http://www.w3.org/1999/xhtml', 'option') as HTMLOptionElement;
        blank.setAttribute('hidden', ''); blank.setAttribute('selected', ''); copy.append(blank); blankSelects.push({ select: copy, blank });
      }
    } else if (source.localName === 'textarea' && source.namespaceURI === 'http://www.w3.org/1999/xhtml') {
      copy.textContent = formState.get(source)?.value ?? '';
    } else if (source.localName === 'option' && source.namespaceURI === 'http://www.w3.org/1999/xhtml') {
      copy.toggleAttribute('selected', !!formState.get(source)?.selected);
    }
    const background = backgrounds.get(copy);
    if (background && /\bpaint\s*\(/i.test(background)) throw new Error('Cannot capture CSS paint worklets in the workflow scene.');
    const backgroundReady = background && style ? observe(resolveWorkflowCssImages(background, baseUri, resolveImage, signal, cssImages).then(value => { signal?.throwIfAborted(); style.setProperty('background-image', value); managedUseBackgrounds.set(copy, style.getPropertyValue('background-image')); })) : undefined;
    if (backgroundReady) images.push(() => backgroundReady);
    const resourceStyles = cssResourceStyles.get(copy);
    if (style && resourceStyles) for (const name of resourceStyles.keys()) {
      processedResourceStyles.add(copy);
      const value = style.getPropertyValue(name);
      const priority = style.getPropertyPriority(name);
      const ready = observe(resolveWorkflowCssImages(value, baseUri, name === 'content' ? resolveContentImage : resolveImage, signal, name === 'content' ? contentImages : cssImages, undefined, name === 'content').then(resolved => {
        signal?.throwIfAborted();
        if (name === 'content' && (style.getPropertyValue(name) !== value || style.getPropertyPriority(name) !== priority)) throw new Error('CSS image resource changed during scene capture.');
        style.setProperty(name, resolved, priority);
        if (name === 'content') contentPriorities.set(copy, style.getPropertyPriority(name));
        resourceStyles.set(name, style.getPropertyValue(name));
      }));
      images.push(() => ready);
    }
    // Placeholder text is clipped to its control. Inside list markers live in the
    // list-item box; outside marker geometry has no measurable DOM rectangle.
    const isPlaceholder = pseudoStyles.get(source)?.has('::placeholder') ?? false;
    const sourceStyle = elementStyles.get(source)!;
    const marker = pseudoStyles.get(source)?.get('::marker');
    const markerContent = marker?.getPropertyValue('content');
    const hasMarker = !!marker && marker.visibility !== 'hidden' && markerContent !== 'none' && (markerContent !== 'normal' || sourceStyle.listStyleType !== 'none' || sourceStyle.listStyleImage !== 'none');
    // Literal marker content or a string list style has no ordinal dependence.
    // Keep the CSSOM value intact and let the browser render it in the clone.
    const isCssString = (value: string) => /^"(?:[^"\\\r\n\f\0]|\\.)*"$/.test(value);
    const staticGradient = markerContent === 'normal' && !!style && style.getPropertyValue('list-style-image') === sourceStyle.listStyleImage && isStaticMarkerGradient(sourceStyle.listStyleImage);
    const staticMarker = isCssString(markerContent ?? '') || (markerContent === 'normal' && (isCssString(sourceStyle.listStyleType) || staticGradient));
    if (hasMarker && sourceStyle.listStylePosition !== 'inside') {
      if (!options.resolveMarkerBounds) {
        if (!options.measureClone) throw new Error('Cannot capture an outside list marker in the workflow scene without marker bounds.');
        clippedOutsideMarkers.push(copy);
      } else {
        const resolved = await waitFor(Promise.resolve(options.resolveMarkerBounds(source, { signal })));
        signal?.throwIfAborted();
        if (!scene.isConnected) throw new Error('Cannot capture an unmounted workflow scene.');
        if (!resolved || ![resolved.x, resolved.y, resolved.width, resolved.height].every(Number.isFinite) || resolved.width <= 0 || resolved.height <= 0 || !Number.isFinite(resolved.x + resolved.width) || !Number.isFinite(resolved.y + resolved.height)) throw new TypeError('Invalid outside list marker bounds.');
        markerBounds.push({ x: resolved.x, y: resolved.y, width: resolved.width, height: resolved.height });
      }
    }
    if (hasMarker && (/url\s*\(/i.test(markerContent ?? '') || (marker?.textShadow && marker.textShadow !== 'none') || parseFloat(marker?.getPropertyValue('-webkit-text-stroke-width') ?? '0') > 0)) throw new Error('Cannot measure an image, stroke or shadow on a list marker in the workflow scene.');
    if (hasMarker && markerContent === 'normal' && sourceStyle.listStyleImage && sourceStyle.listStyleImage !== 'none' && !staticGradient) {
      const listImage = sourceStyle.listStyleImage;
      const svgMarkerToken = String(++svgMarkerSequence);
      const selectedImage = selectUnambiguousMarkerImage(listImage);
      if (!selectedImage || !style) throw new Error('Cannot capture an unsupported list marker image.');
      images.push(async () => {
        const embedded = await resolveWorkflowCssImages(selectedImage.source, baseUri, resolveImage, signal, cssImages);
        signal?.throwIfAborted();
        const rawImageData = /^url\("(data:image\/[^"\\\r\n]+)"\)$/i.exec(embedded)?.[1];
        if (!rawImageData) throw new Error('Cannot capture an unsupported list marker image.');
        const isSvg = /^data:image\/svg\+xml(?:;|,)/i.test(rawImageData);
        const imageData = isSvg ? normalizeSvgMarkerData(doc, rawImageData) : rawImageData;
        if (!isSvg && !/^data:image\/(?:png|jpeg|gif|webp|avif);base64,[a-z0-9+/=]+$/i.test(imageData)) throw new Error('Cannot capture an unsupported list marker image.');
        // Decoders may sniff a different image format despite a misleading MIME.
        if (selectedImage.expectedMime && !hasMarkerImageSignature(doc, imageData, selectedImage.expectedMime)) throw new Error('Cannot verify list marker image type.');
        let svgDimensions: { width: number; height: number } | undefined;
        if (isSvg) {
          if (!deferSvgMarkers || !markerGeometry.has(source) || (selectedImage.density !== null && selectedImage.density !== 1)) throw new Error('Cannot capture an SVG list marker without scale-aware geometry.');
          svgDimensions = validateStaticMarkerSvg(doc, imageData);
        }
        let decoded = markerImageDecodes.get(imageData);
        if (!decoded) {
          decoded = (async () => {
            const image = new view.Image(); image.src = imageData;
            if (typeof image.decode !== 'function') throw new Error('Cannot verify list marker image decoding.');
            try { await image.decode(); } catch (error) { throw new Error('Cannot decode list marker image.', { cause: error }); }
            if (!image.naturalWidth || !image.naturalHeight) throw new Error('Cannot decode list marker image.');
          })();
          markerImageDecodes.set(imageData, decoded);
        }
        await waitFor(decoded);
        signal?.throwIfAborted();
        if (svgDimensions) { copy.setAttribute('data-workflow-svg-marker', svgMarkerToken); deferredMarkers.push({ token: svgMarkerToken, data: imageData, ...svgDimensions, transform: markerGeometry.get(source)! }); }
        const canonicalUrl = `url("${imageData}")`;
        style.setProperty('list-style-image', selectedImage.density === null ? canonicalUrl : `image-set(${canonicalUrl} ${selectedImage.density}dppx)`);
      });
    }
    if (hasMarker && markerContent && hasUnresolvedGeneratedContent(markerContent)) throw new Error('Cannot capture unresolved list marker content in the workflow scene.');
    // After inspecting the complete stylesheet scope, an ordinary identifier
    // can be rendered natively, including browser styles and missing-name fallback.
    const literalSymbols = /^symbols\(\s*(?:(?:cyclic|numeric|alphabetic|symbolic|fixed)\s+)?(?:"[^"\\\r\n\f]*"\s*)+\)$/i.test(sourceStyle.listStyleType);
    if (hasMarker && markerContent === 'normal' && !staticMarker && !literalSymbols && !/^[A-Za-z_][A-Za-z0-9_-]*$/.test(sourceStyle.listStyleType)) throw new Error('Cannot capture an unsupported list marker style in the workflow scene.');
    if (hasMarker && !staticMarker && (markerCounterStyles.has(sourceStyle.listStyleType) || !['disc', 'circle', 'square', 'none'].includes(sourceStyle.listStyleType))) {
      // Ordinals depend on preceding siblings and list scope. Reject a detached or
      // filtered list rather than letting the clone silently renumber its markers.
      const parent = copy.parentElement; const originalParent = sourceParents.get(source);
      if (!parent || !originalParent || originalForCopy.get(parent) !== originalParent) throw new Error('Cannot preserve list numbering outside the workflow scene.');
      let same = listStructure.get(parent);
      if (same === undefined) { const actual = [...parent.children]; const expected = sourceChildren.get(originalParent) ?? []; const attributes = sourceListAttributes.get(originalParent)!; same = (['start', 'reversed', 'type'] as const).every(name => parent.getAttribute(name) === attributes[name]) && actual.length === expected.length && actual.every((child, index) => originalForCopy.get(child) === expected[index] && child.getAttribute('value') === sourceListAttributes.get(expected[index]!)?.value && (child as HTMLElement).style.display === elementStyles.get(expected[index]!)?.display); listStructure.set(parent, same); }
      if (!same) {
        // An explicit valid LI value determines this marker even when preceding
        // items were filtered. Every retained numbered item is checked separately;
        // allow only equivalent browser-generated counter operations and no clone stylesheet.
        const value = sourceListAttributes.get(source)?.value;
        const number = value === null || value === undefined ? NaN : Number(value);
        const attributes = sourceListAttributes.get(originalParent);
        const noCounterOperations = (style?: CSSStyleDeclaration, allowed: Readonly<Record<string, string>> = {}) => !!style && ['counter-reset', 'counter-set', 'counter-increment'].every(property => {
          const operation = style.getPropertyValue(property);
          return !operation || operation === 'none' || operation === allowed[property];
        });
        const sameCounterOperations = (element: Element, original: Element) => ['counter-reset', 'counter-set', 'counter-increment'].every(property =>
          (element as HTMLElement).style.getPropertyValue(property) === elementStyles.get(original)?.getPropertyValue(property));
        const pseudoHasNoOperations = (element: Element) => ['::before', '::after', '::marker'].every(pseudo => {
          const declaration = pseudoStyles.get(element)?.get(pseudo);
          return !declaration || noCounterOperations(declaration);
        });
        let knownChildren = listContainsOnlyClonedChildren.get(parent);
        if (knownChildren === undefined) { knownChildren = [...parent.children].every(child => originalForCopy.has(child)); listContainsOnlyClonedChildren.set(parent, knownChildren); }
        const explicitValue = source.namespaceURI === 'http://www.w3.org/1999/xhtml' && source.localName === 'li' && originalParent.localName === 'ol'
          && value !== null && value !== undefined && /^[+-]?\d+$/.test(value.trim()) && Number.isInteger(number) && number >= -2147483648 && number <= 2147483647
          && copy.getAttribute('value') === value && knownChildren && !hasCloneStylesheet
          && (['start', 'reversed', 'type'] as const).every(name => parent.getAttribute(name) === attributes?.[name])
          && noCounterOperations(elementStyles.get(source), { 'counter-set': `list-item ${number}` })
          && noCounterOperations(elementStyles.get(originalParent), attributes && attributes.reversed !== null ? { 'counter-reset': 'reversed(list-item)' } : {})
          && sameCounterOperations(copy, source) && sameCounterOperations(parent, originalParent)
          && pseudoHasNoOperations(source) && pseudoHasNoOperations(originalParent);
        if (!explicitValue) throw new Error('Cannot preserve list numbering after scene filtering.');
      }
    }
    if (hasMarker && marker?.getPropertyValue('-webkit-text-fill-color') === marker?.getPropertyValue('color')) {
      // Copying a computed currentColor as a concrete inherited fill changes a
      // descendant marker's color in an SVG image. Keep currentColor symbolic.
      for (let element: Element | null = copy; element; element = element.parentElement) {
        const declaration = (element as HTMLElement | SVGElement).style;
        if (declaration && declaration.getPropertyValue('-webkit-text-fill-color') === declaration.color) declaration.setProperty('-webkit-text-fill-color', 'currentcolor');
        if (element === clone) break;
      }
    }
    const passivePseudos = [...(isPlaceholder ? ['::placeholder'] : []), ...(hasMarker ? ['::marker'] : [])];
    const passiveToken = passivePseudos.length ? `wf-passive-${++pseudoSequence}` : '';
    if (passiveToken) { copy.setAttribute('data-workflow-snapshot-passive', passiveToken); passiveElements.push(copy); }
    for (const pseudo of passivePseudos) {
      if (typeof view.CSS?.supports !== 'function' || !view.CSS.supports(`selector(${pseudo})`)) throw new Error(`Cannot capture ${pseudo} in the workflow scene.`);
      const computed = pseudoStyles.get(source)!.get(pseudo)!;
      passiveRules.push(observe((async () => {
        const declaration = targetDocument.createElement('span').style; const declarations: WorkflowStyleDeclaration[] = [];
        for (let n = 0; n < computed.length; n++) {
          const name = computed.item(n); const value = computed.getPropertyValue(name); if (!value || name.startsWith('animation') || name.startsWith('transition')) continue;
          if (/\bpaint\s*\(/i.test(value)) throw new Error('Cannot capture CSS paint worklets in the workflow scene.');
          const resolved = /url\s*\(/i.test(value) ? await resolveWorkflowCssImages(value, baseUri, resolveImage, signal, cssImages) : value;
          signal?.throwIfAborted(); declarations.push([name, resolved, 'important']);
        }
        declarations.push(['animation', 'none', 'important'], ['transition', 'none', 'important']); setWorkflowStyleDeclarations(declaration, declarations);
        return `[data-workflow-snapshot-passive="${passiveToken}"]${pseudo}{${declaration.cssText}}`;
      })()));
    }
    if (capturePseudo) for (const pseudo of ['::before', '::after'] as const) {
      const computed = pseudoStyles.get(source)!.get(pseudo)!; let content = computed.getPropertyValue('content');
      if (!content || content === 'none' || content === 'normal' || computed.display === 'none' || computed.visibility === 'hidden') continue;
      if (hasUnresolvedGeneratedContent(content)) {
        const automatic = automaticCounters?.get(source, pseudo);
        if (!options.resolveGeneratedText && automatic === undefined) throw new Error('Cannot capture unresolved generated content in the workflow scene.', { cause: counterFailure });
        const resolved = options.resolveGeneratedText ? await waitFor(Promise.resolve(options.resolveGeneratedText(source, { pseudo, content, signal }))) : automatic!;
        signal?.throwIfAborted();
        if (!scene.isConnected) throw new Error('Cannot capture an unmounted workflow scene.');
        if (typeof resolved !== 'string') throw new TypeError('Generated text resolver must return a string.');
        content = cssTextLiteral(resolved);
      }
      if (computed.position === 'fixed' || computed.position === 'sticky') throw new Error('Cannot measure fixed or sticky generated content in the workflow scene.');
      if (/^url\("(?:[^"\\]|\\.)*"\)(?:\s*\/\s*(?:"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'))?\s*$/i.test(content) && (!(parseFloat(computed.width) > 0) || !(parseFloat(computed.height) > 0))) throw new Error('Cannot determine generated image dimensions in the workflow scene.');
      const token = `wf-pseudo-${++pseudoSequence}`; copy.setAttribute(pseudo === '::before' ? 'data-workflow-snapshot-before' : 'data-workflow-snapshot-after', token);
      pseudoRules.push(observe((async () => {
        const declaration = targetDocument.createElement('span').style; const declarations: WorkflowStyleDeclaration[] = [];
        for (let n = 0; n < computed.length; n++) {
          const name = computed.item(n); const value = computed.getPropertyValue(name); if (!value || name.startsWith('animation') || name.startsWith('transition')) continue;
          if (name === 'background-image' && /\bpaint\s*\(/i.test(value)) throw new Error('Cannot capture CSS paint worklets in the workflow scene.');
          const resolved = /url\s*\(/i.test(value) ? await resolveWorkflowCssImages(value, baseUri, resolveImage, signal, cssImages) : value;
          declarations.push([name, resolved, computed.getPropertyPriority(name)]);
        }
        setWorkflowStyleDeclarations(declaration, declarations);
        const resolvedContent = await resolveWorkflowCssImages(content, baseUri, resolveImage, signal, cssImages);
        const transform = pseudoTransforms.get(source)?.get(pseudo);
        if (transform !== undefined) declaration.setProperty('transform', transform);
        declaration.setProperty('content', resolvedContent, computed.getPropertyPriority('content'));
        declaration.setProperty('animation', 'none'); declaration.setProperty('transition', 'none');
        return { css: `[data-workflow-snapshot-${pseudo === '::before' ? 'before' : 'after'}="${token}"]${pseudo}{${declaration.cssText}}`, token, copy, source, pseudo, style: declaration.cssText, content: resolvedContent, transformAttested: transform !== undefined, computedTransform: transform !== undefined ? computed.getPropertyValue('transform') : undefined };
      })()));
    }
    if (source.localName === 'iframe' || source.localName === 'video') {
      const media = source as HTMLVideoElement | HTMLIFrameElement; const kind = source.localName as 'iframe' | 'video';
      images.push(async () => {
        if (backgroundReady) await backgroundReady;
        let data: string | undefined;
        if (options.resolveMediaSnapshot) data = await waitFor(Promise.resolve(options.resolveMediaSnapshot(media, { kind, signal })));
        else if (kind === 'video') { const bitmap = bitmaps.get(source); if (bitmap?.error) throw new Error('Cannot capture video pixels in the workflow scene.', { cause: bitmap.error }); data = bitmap?.data; }
        signal?.throwIfAborted();
        if (!data) throw new Error(kind === 'iframe' ? 'Cannot capture embedded frames in the workflow scene.' : 'Cannot capture video pixels in the workflow scene.');
        if (!isWorkflowImageDataUrl(data)) throw new Error('Media resolver did not return an image data URL.');
        const image = targetDocument.createElementNS('http://www.w3.org/1999/xhtml', 'img');
        for (const attribute of [...copy.attributes]) if (!['src', 'srcdoc', 'poster', 'autoplay', 'controls'].includes(attribute.name)) image.setAttributeNS(attribute.namespaceURI, attribute.name, attribute.value);
        image.setAttribute('src', data); if (copy === clone) clone = image; else copy.replaceWith(image);
      });
      continue;
    }
    if (source.localName === 'canvas' && source.namespaceURI === 'http://www.w3.org/1999/xhtml') {
      const bitmap = bitmaps.get(source);
      const canvas = source as HTMLCanvasElement;
      const dimensions = canvasSnapshotDimensions.get(canvas);
      const parent = copy.parentNode;
      const geometry = canvasCloneGeometry(copy);
      const content = style?.getPropertyValue('content') ?? '';
      const contentPriority = style?.getPropertyPriority('content') ?? '';
      const assertCurrent = () => {
        signal?.throwIfAborted();
        if (sourceChanged || sourceObserver?.takeRecords().length || !scene.isConnected || !dimensions || canvas.width !== dimensions.width || canvas.height !== dimensions.height) throw new Error('Canvas snapshot source changed during scene capture.');
        if ((copy !== clone && !clone.contains(copy)) || copy.parentNode !== parent || canvasCloneGeometry(copy) !== geometry || (style?.getPropertyValue('content') ?? '') !== content || (style?.getPropertyPriority('content') ?? '') !== contentPriority) throw new Error('Canvas snapshot clone changed during scene capture.');
      };
      if (!options.resolveCanvasSnapshot && (bitmap?.error || !bitmap?.data)) throw new Error('Cannot capture canvas pixels in the workflow scene.', { cause: bitmap?.error });
      images.push(async () => {
        let data = bitmap?.data;
        if (options.resolveCanvasSnapshot && !isCssContentImage(content)) {
          assertCurrent();
          const snapshot = await waitFor(Promise.resolve(options.resolveCanvasSnapshot(canvas, { signal })));
          assertCurrent();
          if (snapshot !== undefined) {
            if (!isWorkflowImageDataUrl(snapshot)) throw new TypeError('Canvas snapshot must be an image data URL or undefined.');
            if (!dimensions || dimensions.width <= 0 || dimensions.height <= 0) throw new Error('Cannot verify canvas snapshot dimensions.');
            const probe = new view.Image(); probe.src = snapshot;
            try { await waitFor(probe.decode()); } catch (error) { signal?.throwIfAborted(); throw new Error('Cannot decode canvas snapshot.', { cause: error }); }
            assertCurrent();
            if (probe.naturalWidth !== dimensions.width || probe.naturalHeight !== dimensions.height) throw new Error('Canvas snapshot dimensions do not match the source.');
            data = snapshot;
          }
        }
        if (!data) throw new Error('Cannot capture canvas pixels in the workflow scene.', { cause: bitmap?.error });
        if (backgroundReady) await backgroundReady;
        if (options.resolveCanvasSnapshot && !isCssContentImage(content)) assertCurrent();
        const image = targetDocument.createElementNS('http://www.w3.org/1999/xhtml', 'img');
        for (const attribute of Array.from(copy.attributes)) image.setAttributeNS(attribute.namespaceURI, attribute.name, attribute.value);
        image.setAttribute('src', data);
        if (copy === clone) clone = image; else copy.replaceWith(image);
        if (options.resolveCanvasSnapshot && !isCssContentImage(content)) canvasSnapshotClones.set(image as HTMLImageElement, { source: canvas, parent, src: data, geometry: canvasCloneGeometry(image) });
      });
      continue;
    }
    if (source.localName === 'img' || (source.namespaceURI === 'http://www.w3.org/2000/svg' && source.localName === 'image')) {
      const htmlImage = source.localName === 'img';
      // A CSS image replaces the element's native image, so a broken or
      // inaccessible src must not prevent capturing the visible replacement.
      const content = htmlImage ? style?.getPropertyValue('content') ?? '' : '';
      if (htmlImage && isCssContentImage(content)) {
        copy.removeAttribute('srcset'); copy.removeAttribute('sizes');
        copy.setAttribute('src', 'data:image/gif;base64,R0lGODlhAQABAAD/ACwAAAAAAQABAAACADs=');
        continue;
      }
      const ref = imageSource.get(source) ?? '';
      if (!ref && !(htmlImage && options.resolveImageSnapshot)) continue;
      const src = ref ? new URL(ref, baseUri).href : '';
      copy.removeAttribute('srcset'); copy.removeAttribute('sizes');
      const assign = (data: string) => {
        if (htmlImage) copy.setAttribute('src', data);
        else { copy.removeAttributeNS('http://www.w3.org/1999/xlink', 'href'); copy.setAttribute('href', data); managedUseImages.set(copy, data); }
      };
      if (htmlImage && options.resolveImageSnapshot) {
        const image = source as HTMLImageElement; const dimensions = imageSnapshotDimensions.get(source)!;
        const parent = copy.parentNode; const initialSrc = copy.getAttribute('src');
        const initialContent = style?.getPropertyValue('content') ?? ''; const priority = style?.getPropertyPriority('content') ?? '';
        const assertCurrent = () => {
          signal?.throwIfAborted();
          if (sourceChanged || sourceObserver?.takeRecords().length || !scene.isConnected || (image.currentSrc || image.src) !== ref || image.naturalWidth !== dimensions.width || image.naturalHeight !== dimensions.height) throw new Error('Image snapshot source changed during scene capture.');
          if ((copy !== clone && !clone.contains(copy)) || copy.parentNode !== parent || copy.getAttribute('src') !== initialSrc || copy.hasAttribute('srcset') || copy.hasAttribute('sizes') || (style?.getPropertyValue('content') ?? '') !== initialContent || (style?.getPropertyPriority('content') ?? '') !== priority) throw new Error('Image snapshot clone changed during scene capture.');
        };
        images.push(async () => {
          assertCurrent();
          const snapshot = await waitFor(Promise.resolve(options.resolveImageSnapshot!(image, { currentSrc: src, signal })));
          assertCurrent();
          let data: string; let snapshotSrcset: string | undefined;
          if (snapshot === undefined) {
            if (!src) return;
            data = src.startsWith('data:image/') ? src : await waitFor(resolveImage(src, signal));
          }
          else {
            if (!isWorkflowImageDataUrl(snapshot)) throw new TypeError('Image snapshot must be an image data URL or undefined.');
            if (!(dimensions.width > 0 && dimensions.height > 0)) throw new Error('Cannot verify image snapshot intrinsic dimensions.');
            const probe = new view.Image(); probe.src = snapshot;
            try { await waitFor(probe.decode()); } catch (error) { signal?.throwIfAborted(); throw new Error('Cannot decode image snapshot.', { cause: error }); }
            assertCurrent();
            if (typeof view.createImageBitmap !== 'function') throw new Error('Cannot verify image snapshot pixel dimensions.');
            // The bitmap is used only for pixel dimensions: animated image
            // bitmap pixels need not be the frame currently shown by the DOM.
            const pendingBitmap = Promise.resolve().then(() => view.createImageBitmap(image));
            let bitmap: ImageBitmap | undefined;
            try {
              bitmap = await waitFor(pendingBitmap); assertCurrent();
              if (bitmap.width !== probe.naturalWidth || bitmap.height !== probe.naturalHeight) throw new Error('Image snapshot intrinsic dimensions do not match the source.');
            } catch (error) {
              if (!bitmap) void pendingBitmap.then(value => value.close(), () => {});
              signal?.throwIfAborted(); throw error;
            } finally { bitmap?.close(); }
            if (probe.naturalWidth !== dimensions.width || probe.naturalHeight !== dimensions.height) {
              const density = probe.naturalWidth / dimensions.width;
              if (!Number.isFinite(density) || density <= 0) throw new Error('Image snapshot intrinsic dimensions do not match the source.');
              snapshotSrcset = `${snapshot} ${density}x`;
              const densityProbe = new view.Image(); densityProbe.srcset = snapshotSrcset;
              try { await waitFor(densityProbe.decode()); } catch (error) { signal?.throwIfAborted(); throw new Error('Cannot decode image snapshot density.', { cause: error }); }
              assertCurrent();
              if (densityProbe.naturalWidth !== dimensions.width || densityProbe.naturalHeight !== dimensions.height) throw new Error('Image snapshot intrinsic dimensions do not match the source.');
            }
            data = snapshot;
          }
          assertCurrent();
          if (!isWorkflowImageDataUrl(data)) throw new Error('Image resolver did not return an image data URL.');
          if (snapshotSrcset) { copy.removeAttribute('src'); copy.setAttribute('srcset', snapshotSrcset); }
          else assign(data);
          imageSnapshotClones.set(copy, { source, src: copy.getAttribute('src'), srcset: copy.getAttribute('srcset'), parent, content: initialContent, priority });
        });
        continue;
      }
      if (src.startsWith('data:image/')) assign(src);
      else {
        const resolve = resolveImage;
        images.push(async () => {
          const pending = resolve(src, signal);
          const data = signal ? await new Promise<string>((accept, reject) => {
            const abort = () => { signal.removeEventListener('abort', abort); reject(signal.reason); };
            signal.addEventListener('abort', abort, { once: true });
            if (signal.aborted) abort();
            pending.then(accept, reject).finally(() => signal.removeEventListener('abort', abort));
          }) : await pending;
          signal?.throwIfAborted();
          if (!isWorkflowImageDataUrl(data)) throw new Error('Image resolver did not return an image data URL.');
          assign(data);
        });
      }
    }
  }
  for (const [copy, resourceStyles] of cssResourceStyles) {
    if (processedResourceStyles.has(copy) || (copy !== clone && !clone.contains(copy)) || originalForCopy.has(copy)) continue;
    const style = (copy as HTMLElement | SVGElement).style;
    for (const name of resourceStyles.keys()) {
      const value = style.getPropertyValue(name);
      const priority = style.getPropertyPriority(name);
      const ready = observe(resolveWorkflowCssImages(value, baseUri, name === 'content' ? resolveContentImage : resolveImage, signal, name === 'content' ? contentImages : cssImages, undefined, name === 'content').then(resolved => {
        signal?.throwIfAborted();
        if (name === 'content' && (style.getPropertyValue(name) !== value || style.getPropertyPriority(name) !== priority)) throw new Error('CSS image resource changed during scene capture.');
        style.setProperty(name, resolved, priority);
        if (name === 'content') contentPriorities.set(copy, style.getPropertyPriority(name));
        resourceStyles.set(name, style.getPropertyValue(name));
      }));
      images.push(() => ready);
    }
  }
  const [, pseudoCss, passiveCss] = await Promise.all([Promise.all(images.map((resolve) => observe(Promise.resolve().then(resolve)))), Promise.all(pseudoRules), Promise.all(passiveRules)]);
  if (pseudoCss.length || passiveCss.length || markerCounterStyles.size) { const style = targetDocument.createElementNS('http://www.w3.org/1999/xhtml', 'style'); style.textContent = [...markerCounterStyles.values(), ...pseudoCss.map(item => item.css), ...passiveCss].join('\n'); clone.append(style); generatedSceneStyle = style; generatedSceneStyleText = style.textContent; }
  signal?.throwIfAborted();
  let measuredBounds = { ...bounds };
  for (const markerBound of markerBounds) {
    const left = Math.min(measuredBounds.x, markerBound.x); const top = Math.min(measuredBounds.y, markerBound.y);
    const right = Math.max(measuredBounds.x + measuredBounds.width, markerBound.x + markerBound.width); const bottom = Math.max(measuredBounds.y + measuredBounds.height, markerBound.y + markerBound.height);
    if (!Number.isFinite(right - left) || !Number.isFinite(bottom - top)) throw new TypeError('Invalid combined scene bounds.');
    if (!Number.isFinite(right - left) || !Number.isFinite(bottom - top)) throw new TypeError('Invalid combined scene bounds.');
    measuredBounds = { x: left, y: top, width: right - left, height: bottom - top };
  }
  if (sandbox && options.measureClone) {
    signal?.throwIfAborted();
    Object.assign(clone.style, { position: 'relative', left: '0px', top: '0px', right: 'auto', bottom: 'auto', width: `${options.measureClone.width}px`, height: `${options.measureClone.height}px`, transform: 'none', overflow: 'visible' });
    targetDocument.body.append(clone);
    for (const item of pseudoCss) if (item.transformAttested && clone.contains(item.copy) && targetDocument.defaultView!.getComputedStyle(item.copy, item.pseudo).transform !== item.computedTransform) throw new Error('Pseudo transform resolver does not match the captured transform.');
    const pseudoScroll = (element: Element) => { const original = originalForCopy.get(element); return original ? sourceScroll.get(original) : undefined; };
    const pseudoStyle = (item: (typeof pseudoCss)[number]) => {
      const computed = targetDocument.defaultView!.getComputedStyle(item.copy, item.pseudo);
      const declaration = targetDocument.createElement('span').style;
      setWorkflowStyleDeclarations(declaration, Array.from({ length: computed.length }, (_, i) => { const name = computed.item(i); return [name, computed.getPropertyValue(name), computed.getPropertyPriority(name)] as const; }));
      return declaration.cssText;
    };
    const projectedPseudoStyles = options.resolvePseudoBounds ? [] : pseudoCss.map(pseudoStyle);
    const clipProofs = options.resolvePseudoBounds ? [] : collectWorkflowPseudoClipBoundsEach(clone, pseudoCss.map((item, index) => ({ ...item, style: projectedPseudoStyles[index]! })), pseudoScroll);
    const clippedItems = pseudoCss.filter((_item, index) => clipProofs[index] !== undefined);
    const clippedStyles = new Map(pseudoCss.flatMap((item, index) => clipProofs[index] === undefined ? [] : [[item, projectedPseudoStyles[index]!] as const]));
    const measuredItems = options.resolvePseudoBounds ? [] : pseudoCss.filter((_item, index) => clipProofs[index] === undefined);
    let clippedPseudoBounds = clipProofs.filter((rect): rect is DOMRect => rect !== undefined);
    // DOM APIs do not expose pseudo-element boxes. Temporarily replace the two generated
    // boxes with inert, computed-style proxies in the isolated document for measurement.
    const suppression = targetDocument.createElement('style');
    suppression.textContent = measuredItems.map(item => { const name = item.pseudo === '::before' ? 'before' : 'after'; return `[data-workflow-snapshot-${name}="${item.token}"]${item.pseudo}`; }).join(',') + (measuredItems.length ? '{content:none!important}' : '');
    if (measuredItems.length) targetDocument.head.append(suppression);
    const pseudoProxies: HTMLElement[] = [];
    const mixedProxies: HTMLElement[] = [];
    const generatedImages: HTMLImageElement[] = [];
    const selfClippedParents: Element[] = [];
    for (const item of measuredItems) {
      if (item.copy.namespaceURI !== 'http://www.w3.org/1999/xhtml' || ['img', 'input', 'video', 'iframe', 'canvas'].includes(item.copy.localName)) throw new Error('Cannot measure generated content on a replaced or SVG element.');
      const text = generatedText(item.content);
      // A URL followed by text or another image is a generated sequence, not one
      // replaced box: a single proxy rectangle can miss overflowing content.
      const singleImage = /^url\("(?:[^"\\]|\\.)*"\)(?:\s*\/\s*(?:"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'))?\s*$/i.test(item.content);
      const mixed = text === undefined && !singleImage ? generatedImageText(item.content) : undefined;
      if (text === undefined && !singleImage && !mixed) throw new Error('Cannot measure generated content with this content value.');
      if (mixed && targetDocument.compatMode !== 'CSS1Compat') throw new Error('Cannot measure generated image and text without standards-mode layout.');
      const proxy = targetDocument.createElement('span'); proxy.style.cssText = item.style; if (text !== undefined || mixed) proxy.style.removeProperty('content');
      if (mixed && proxy.style.writingMode && proxy.style.writingMode !== 'horizontal-tb') {
        const style = proxy.style;
        const clipped = ['hidden', 'clip'].includes(style.overflowX) && ['hidden', 'clip'].includes(style.overflowY);
        const dimension = (value: string) => /^\d+(?:\.\d+)?px$/.test(value) && parseFloat(value) > 0;
        const effects = ['transform', 'translate', 'rotate', 'scale', 'perspective', 'offset-path', 'filter', 'backdrop-filter', 'box-shadow'];
        const outset = style.getPropertyValue('border-image-outset'); const clipMargin = style.getPropertyValue('overflow-clip-margin');
        if (style.position !== 'absolute' || !clipped || !dimension(style.width) || !dimension(style.height) || effects.some(name => { const value = style.getPropertyValue(name); return value && value !== 'none'; }) || (style.outlineStyle && style.outlineStyle !== 'none') || (outset && !/^0(?:px)?(?:\s+0(?:px)?){0,3}$/.test(outset)) || (clipMargin && clipMargin !== '0px')) throw new Error('Cannot measure generated image and text in this writing mode.');
        setWorkflowStyleDeclarations(style, Array.from(style, name => [name, style.getPropertyValue(name), 'important'] as const));
        if (item.pseudo === '::before') item.copy.insertBefore(proxy, item.copy.firstChild); else item.copy.append(proxy);
        pseudoProxies.push(proxy); selfClippedParents.push(item.copy); continue;
      }
      if (mixed && ['absolute', 'fixed', 'sticky'].includes(proxy.style.position)) {
        // The measurement clone is forced to position:relative, so an out-of-flow
        // proxy would resolve its live computed offsets against the clone instead
        // of the live containing block. Accept only an absolute pseudo whose
        // containing block lies inside the scene in the live DOM as well.
        const establishes = (style: CSSStyleDeclaration) => (style.position && style.position !== 'static') || style.getPropertyValue('contain').split(/\s+/).some(value => ['layout', 'paint', 'content', 'strict'].includes(value));
        let inside = proxy.style.position === 'absolute' && establishes(view.getComputedStyle(scene));
        for (let element: Element | null = item.copy; !inside && proxy.style.position === 'absolute' && element && element !== clone; element = element.parentElement) inside = establishes(targetDocument.defaultView!.getComputedStyle(element));
        if (!inside) throw new Error('Cannot measure generated content whose containing block lies outside the exported scene.');
      }
      setWorkflowStyleDeclarations(proxy.style, Array.from(proxy.style, name => [name, proxy.style.getPropertyValue(name), 'important'] as const));
      if (text !== undefined) proxy.textContent = text;
      if (mixed) {
        mixedProxies.push(proxy);
        for (const part of mixed) {
          if ('text' in part) proxy.append(targetDocument.createTextNode(part.text));
          else {
            const image = targetDocument.createElement('img');
            image.style.setProperty('all', 'initial', 'important'); image.style.setProperty('display', 'inline', 'important');
            image.src = part.image; proxy.append(image); generatedImages.push(image);
          }
        }
      }
      if (item.pseudo === '::before') item.copy.insertBefore(proxy, item.copy.firstChild); else item.copy.append(proxy);
      pseudoProxies.push(proxy);
    }
    if (generatedImages.length) { await waitFor(Promise.all(generatedImages.map(image => image.decode()))); signal?.throwIfAborted(); }
    // Trigger font selection in the isolated document before measuring, then wait for its faces.
    clone.getBoundingClientRect();
    const fontReady = targetDocument.fonts?.ready;
    if (fontReady) {
      if (signal) await new Promise<void>((resolve, reject) => {
        const abort = () => { signal.removeEventListener('abort', abort); reject(signal.reason); };
        signal.addEventListener('abort', abort, { once: true }); if (signal.aborted) abort();
        fontReady.then(() => resolve(), reject).finally(() => signal.removeEventListener('abort', abort));
      }); else await fontReady;
      signal?.throwIfAborted();
    }
    // Standalone captures can be embedded in arbitrary wrappers. Canvas PNG
    // supplies a fixed wrapper, permitting this narrow stylesheet subset.
    const textShadowStylesStable = (outline = false) => {
      try {
        if ((targetDocument.adoptedStyleSheets?.length ?? 0) || typeof targetDocument.getAnimations !== 'function' || targetDocument.getAnimations().length || targetDocument.querySelector('link[rel~="stylesheet" i]')) return false;
        if (!targetDocument.styleSheets.length && !targetDocument.querySelector('style')) return true;
        if ((!options.resolveTextShadowBounds && !outline) || !isWorkflowCanvasCapture(options) || deferredMarkers.length) return false;
        const tokens = new Map<string, boolean>();
        for (const element of clone.querySelectorAll('*')) {
          const keys = [...Array.from(element.classList, name => '.' + name), ...(element.id ? ['#' + element.id] : [])];
          for (const key of keys) tokens.set(key, (tokens.get(key) ?? true) && originalForCopy.has(element));
        }
        const rootKeys = new Set([...Array.from(clone.classList, name => '.' + name), ...(clone.id ? ['#' + clone.id] : [])]);
        const Parser = targetDocument.defaultView!.CSSStyleSheet;
        if (!Parser || typeof Parser.prototype.replaceSync !== 'function') return false;
        for (const sheet of targetDocument.styleSheets) {
          const owner = sheet.ownerNode as HTMLStyleElement | null;
          if (!owner || owner.localName !== 'style' || !clone.contains(owner) || sheet.disabled || sheet.media.mediaText) return false;
          const text = owner.textContent ?? '';
          if (/@import|url\s*\(|var\s*\(|env\s*\(|attr\s*\(|image-set\s*\(|cross-fade\s*\(|\\/i.test(text)) return false;
          const parsed = new Parser(); parsed.replaceSync(text);
          const expected = Array.from(parsed.cssRules, rule => rule.cssText);
          const actual = Array.from(sheet.cssRules, rule => rule.cssText);
          if (JSON.stringify(expected) !== JSON.stringify(actual)) return false;
          for (const rule of sheet.cssRules) {
            if (rule.type !== 1 || !(rule as CSSStyleRule).selectorText.split(',').every(selector => {
              const key = selector.trim();
              return /^[.#][a-zA-Z_][\w-]*$/.test(key) && !rootKeys.has(key) && tokens.get(key) === true;
            })) return false;
          }
        }
        return true;
      } catch { return false; }
    };
    const textShadowStylesInitiallyStable = textShadowStylesStable();
    const projectionObserver = selfClippedParents.length ? new targetDocument.defaultView!.MutationObserver(() => {}) : undefined;
    projectionObserver?.observe(clone, { subtree: true, childList: true, attributes: true, characterData: true });
    const projectionStyles = () => JSON.stringify([...Array.from(targetDocument.styleSheets), ...(targetDocument.adoptedStyleSheets ?? [])].map(sheet => Array.from(sheet.cssRules, rule => rule.cssText)));
    try {
      const beforeProjectionStyles = (projectionObserver || clippedItems.length) && options.prepareMeasuredClone ? projectionStyles() : undefined;
      options.prepareMeasuredClone?.(clone);
      if (projectionObserver?.takeRecords().length || (beforeProjectionStyles !== undefined && beforeProjectionStyles !== projectionStyles()) || clippedItems.some(item => pseudoStyle(item) !== clippedStyles.get(item))) throw new Error('Cannot measure generated image and text after clone projection changes.');
    } finally { projectionObserver?.disconnect(); }
    signal?.throwIfAborted();
    if (hasSourceScroll) {
      const safeStylesheets = (!options.fontCss || selectSafeFontCss(options.fontCss, targetDocument))
        && [...clone.querySelectorAll('style, link[rel~="stylesheet" i]')].every(style => style === generatedSceneStyle || (style.localName === 'style' && selectSafeFontCss(style.textContent ?? '', targetDocument)))
        && [...targetDocument.head.querySelectorAll('style, link[rel~="stylesheet" i]')].every(style => style === suppression || (style.localName === 'style' && selectSafeFontCss(style.textContent ?? '', targetDocument)))
        && (targetDocument.adoptedStyleSheets?.length ?? 0) === 0;
      restoreWorkflowScroll(clone, originalForCopy, sourceScroll, sourceRects, sourceChildren, elementStyles, pseudoStyles, safeStylesheets);
    }
    for (const item of pseudoCss) if (item.transformAttested && clone.contains(item.copy) && targetDocument.defaultView!.getComputedStyle(item.copy, item.pseudo).transform !== item.computedTransform) throw new Error('Pseudo transform resolver does not match the projected transform.');
    const ancestorInk: { left: number; top: number; right: number; bottom: number }[] = [];
    const unresolvedAncestorInk: { element: Element; effects: Readonly<{ boxShadow: string; outlineStyle: string; borderImageOutset: string; filter: string; backdropFilter: string }> }[] = [];
    const inkOwners = options.resolvePseudoBounds ? pseudoCss.filter(item => clone.contains(item.copy)).map(item => item.copy) : [...clippedItems.filter(item => clone.contains(item.copy)).map(item => item.copy), ...selfClippedParents];
    if (inkOwners.length) {
      const related = new Set<Element>();
      for (const owner of inkOwners) for (let current: Element | null = owner; current && !related.has(current); current = current.parentElement) { related.add(current); if (current === clone) break; }
      const safe = new WeakMap<Element, boolean>(); const styles = new WeakMap<Element, CSSStyleDeclaration>(); const pending: { element: Element; safe: boolean }[] = [{ element: clone, safe: true }];
      while (pending.length) {
        const entry = pending.pop()!; const style = targetDocument.defaultView!.getComputedStyle(entry.element);
        const effects = ['transform', 'translate', 'rotate', 'scale', 'perspective', 'offset-path'];
        const zoom = style.getPropertyValue('zoom');
        const current = entry.safe && !effects.some(name => { const value = style.getPropertyValue(name); return value && value !== 'none'; }) && (!zoom || zoom === '1' || zoom === 'normal');
        safe.set(entry.element, current); styles.set(entry.element, style);
        for (const child of entry.element.children) pending.push({ element: child, safe: current });
      }
      if (selfClippedParents.some(parent => !safe.get(parent))) throw new Error('Cannot measure generated image and text through ancestor effects.');
      for (const element of related) {
        const style = styles.get(element); if (!style) throw new Error('Cannot measure a detached generated-content ancestor.');
        const effects = Object.freeze({ boxShadow: style.getPropertyValue('box-shadow'), outlineStyle: style.getPropertyValue('outline-style'), borderImageOutset: style.getPropertyValue('border-image-outset'), filter: style.getPropertyValue('filter'), backdropFilter: style.getPropertyValue('backdrop-filter') });
        const hasFilter = (effects.filter && effects.filter !== 'none' && !isWorkflowNonExpandingFilter(effects.filter)) || (effects.backdropFilter && effects.backdropFilter !== 'none');
        const borderImageSource = style.getPropertyValue('border-image-source');
        const hasEffect = hasFilter || (effects.boxShadow && effects.boxShadow !== 'none') || (effects.outlineStyle && !['none', 'hidden'].includes(effects.outlineStyle)) || (borderImageSource && borderImageSource !== 'none' && !/^0(?:px)?(?:\s+0(?:px)?){0,3}$/.test(effects.borderImageOutset));
        if (hasEffect) {
          try {
            if (hasFilter) throw new WorkflowUnmeasurableAncestorInkError('Cannot measure an ancestor filter in the workflow scene.');
            const ink = workflowAncestorInkBounds(element, style);
            if (ink.length && !safe.get(element)) throw new WorkflowUnmeasurableAncestorInkError('Cannot measure transformed ancestor effects in the workflow scene.');
            for (const bounds of ink) ancestorInk.push(bounds);
          } catch (error) {
            if (!(error instanceof WorkflowUnmeasurableAncestorInkError) || !options.resolveAncestorInkBounds) throw error;
            unresolvedAncestorInk.push({ element, effects });
          }
        }
      }
    }
    if (clippedItems.length) {
      const current = collectWorkflowPseudoClipBoundsEach(clone, clippedItems.map(item => ({ ...item, style: pseudoStyle(item) })), pseudoScroll);
      if (current.some(rect => !rect)) throw new Error('Clipped generated content changed during scene measurement.');
      clippedPseudoBounds = current as DOMRect[];
    }
    const textShadows = (textShadowStylesInitiallyStable && textShadowStylesStable()) || options.resolveTextShadowBounds
      ? collectWorkflowClippedTextShadows(clone, originalForCopy, pseudoScroll, isCssContentImage)
      : undefined;
    const unboundedTextShadows = options.resolveTextShadowBounds && textShadows
      ? textShadowStylesInitiallyStable && textShadowStylesStable() ? textShadows.unresolved : [...textShadows.items, ...textShadows.unresolved]
      : [];
    if (unboundedTextShadows.length && (!textShadowStylesInitiallyStable || !textShadowStylesStable())) throw new Error('Cannot resolve text shadow bounds with measurement stylesheets or animations.');
    const textShadowSheets = unboundedTextShadows.length ? Array.from(targetDocument.styleSheets, sheet => ({
      sheet, owner: sheet.ownerNode, text: sheet.ownerNode?.textContent,
      disabled: sheet.disabled, media: sheet.media.mediaText,
      rules: Array.from(sheet.cssRules, rule => rule.cssText),
    })) : [];
    const filterProjectionSafe = isWorkflowCanvasCapture(options) || (!options.prepareClone && !options.prepareMeasuredClone);
    const filterSource = filterProjectionSafe ? (element: Element) => {
      const source = originalForCopy.get(element);
      if (!source || elementStyles.get(source)?.getPropertyValue('filter') !== targetDocument.defaultView!.getComputedStyle(element).getPropertyValue('filter')) return false;
      if (source.localName === 'img') { const image = source as HTMLImageElement; return image.complete && image.naturalWidth > 0 && image.naturalHeight > 0; }
      return true;
    } : undefined;
    const boxShadows = collectWorkflowBoxShadowBounds(clone, element => {
      const source = originalForCopy.get(element);
      return !source || sourceShadowTransformSafe.get(source) === true;
    }, 'box-shadow', filterSource);
    for (const bounds of boxShadows.bounds) ancestorInk.push(bounds);
    const unresolvedElements = new Set(unresolvedAncestorInk.map(item => item.element));
    for (const item of boxShadows.unresolved) {
      if (!options.resolveAncestorInkBounds) throw new Error('Cannot measure a box shadow in the workflow scene.');
      if (!unresolvedElements.has(item.element)) { unresolvedElements.add(item.element); unresolvedAncestorInk.push(item); }
    }
    const origin = clone.getBoundingClientRect();
    let left = measuredBounds.x; let top = measuredBounds.y; let right = measuredBounds.x + measuredBounds.width; let bottom = measuredBounds.y + measuredBounds.height;
    for (const rect of ancestorInk) { left = Math.min(left, rect.left - origin.left); top = Math.min(top, rect.top - origin.top); right = Math.max(right, rect.right - origin.left); bottom = Math.max(bottom, rect.bottom - origin.top); }
    const resolvesInk = !!((options.resolvePseudoBounds && pseudoCss.length) || unresolvedAncestorInk.length || unboundedTextShadows.length);
    if (resolvesInk) {
      let mutated = false;
      const observeMutation = new targetDocument.defaultView!.MutationObserver(() => { mutated = true; });
      observeMutation.observe(targetDocument.documentElement, { subtree: true, childList: true, attributes: true, characterData: true });
      const elements = [clone, ...clone.querySelectorAll<HTMLElement>('*')];
      const scrolls = elements.map(element => [element.scrollLeft, element.scrollTop] as const);
      const windowScroll = [targetDocument.defaultView!.scrollX, targetDocument.defaultView!.scrollY] as const;
      try {
        const snapshotBounds = (element: Element) => {
          signal?.throwIfAborted();
          const rect = element.getBoundingClientRect();
          const result = Object.freeze({ x: rect.left - origin.left, y: rect.top - origin.top, width: rect.width, height: rect.height });
          if (![result.x, result.y, result.width, result.height].every(Number.isFinite)) throw new TypeError('Invalid generated-content owner bounds.');
          return result;
        };
        const pseudoContexts = options.resolvePseudoBounds ? pseudoCss.filter(item => clone.contains(item.copy)).map(item => ({ item, ownerBounds: snapshotBounds(item.copy) })) : [];
        const ancestorContexts = unresolvedAncestorInk.map(item => ({ item, ownerBounds: snapshotBounds(item.element) }));
        const textFingerprint = (element: Element) => {
          const source = originalForCopy.get(element);
          if (!source || !scene.contains(source) || !clone.contains(element) || initialTextOwners.get(source) !== textOwnerSnapshot(source)) throw new Error('Text shadow owner changed during capture.');
          return JSON.stringify([textOwnerSnapshot(source), textOwnerSnapshot(element)]);
        };
        const textContexts = unboundedTextShadows.map(item => ({ item, ownerBounds: snapshotBounds(item.copy), before: textFingerprint(item.copy), textShadow: targetDocument.defaultView!.getComputedStyle(item.copy).textShadow }));

        const assertCurrent = () => {
          signal?.throwIfAborted();
          if (!scene.isConnected) throw new Error('Cannot capture an unmounted workflow scene.');
          if (sourceChanged || sourceObserver?.takeRecords().length) throw new Error('Pseudo or ancestor bounds resolver source changed during capture.');
          if (mutated || observeMutation.takeRecords().length) throw new Error('Pseudo or ancestor bounds resolver changed the measurement scene.');
        };
        const mergeResolved = (resolved: PngBounds, kind: 'pseudo' | 'ancestor') => {
          assertCurrent();
          if (!resolved) throw new TypeError(`Invalid generated ${kind} bounds.`);
          const { x, y, width, height } = resolved;
          assertCurrent();
          if (![x, y, width, height].every(Number.isFinite) || width <= 0 || height <= 0 || !Number.isFinite(x + width) || !Number.isFinite(y + height)) throw new TypeError(`Invalid generated ${kind} bounds.`);
          left = Math.min(left, x); top = Math.min(top, y); right = Math.max(right, x + width); bottom = Math.max(bottom, y + height);
        };
        for (const { item, ownerBounds } of ancestorContexts) {
          assertCurrent();
          const resolved = await waitFor(Promise.resolve(options.resolveAncestorInkBounds!(originalForCopy.get(item.element) ?? null, { ownerBounds, tagName: item.element.localName, effects: item.effects, signal })));
          mergeResolved(resolved, 'ancestor');
        }
        for (const { item, ownerBounds, textShadow } of textContexts) {
          assertCurrent();
          const source = originalForCopy.get(item.copy);
          if (!source) throw new Error('Text shadow owner changed during capture.');
          const resolved = await waitFor(Promise.resolve(options.resolveTextShadowBounds!(source, { ownerBounds, textShadow, signal })));
          mergeResolved(resolved, 'ancestor');
        }
        for (const { item, ownerBounds } of pseudoContexts) {
          assertCurrent();
          const resolved = await waitFor(Promise.resolve(options.resolvePseudoBounds!(item.source, { pseudo: item.pseudo, content: item.content, ownerBounds, signal })));
          mergeResolved(resolved, 'pseudo');
        }
        if (textContexts.length && (textShadowSheets.length !== targetDocument.styleSheets.length || textShadowSheets.some((entry, index) => {
          const sheet = targetDocument.styleSheets[index];
          return sheet !== entry.sheet || sheet.ownerNode !== entry.owner || sheet.ownerNode?.textContent !== entry.text || sheet.disabled !== entry.disabled || sheet.media.mediaText !== entry.media || JSON.stringify(Array.from(sheet.cssRules, rule => rule.cssText)) !== JSON.stringify(entry.rules);
        }))) throw new Error('Text shadow stylesheet changed during bounds resolution.');
        if (textContexts.length && (!textShadowStylesStable() || textContexts.some(({ item, before }) => textFingerprint(item.copy) !== before))) throw new Error('Text shadow changed during bounds resolution.');
        if (elements.some((element, index) => element.scrollLeft !== scrolls[index]![0] || element.scrollTop !== scrolls[index]![1]) || targetDocument.defaultView!.scrollX !== windowScroll[0] || targetDocument.defaultView!.scrollY !== windowScroll[1]) throw new Error('Pseudo bounds resolver changed the measurement scene.');
      } finally { observeMutation.disconnect(); }
    }
    // Resolve all host callbacks before measuring outlines. Only certify the
    // stylesheet when an outline actually needs bounds.
    const finalInk = resolvesInk ? collectWorkflowBoxShadowBounds(clone, element => {
      const source = originalForCopy.get(element);
      return !source || sourceShadowTransformSafe.get(source) === true;
    }, 'outline', filterSource) : boxShadows;
    const outlines = finalInk.outlines;
    if (outlines.length && textShadowStylesStable(true)) for (const rect of outlines) {
      left = Math.min(left, rect.left - origin.left); top = Math.min(top, rect.top - origin.top);
      right = Math.max(right, rect.right - origin.left); bottom = Math.max(bottom, rect.bottom - origin.top);
    }
    const filters = finalInk.filters;
    if (filters.length && !targetDocument.styleSheets.length && !(targetDocument.adoptedStyleSheets?.length ?? 0) && !targetDocument.querySelector('style, link[rel~="stylesheet" i]') && typeof targetDocument.getAnimations === 'function' && !targetDocument.getAnimations().length) for (const rect of filters) {
      left = Math.min(left, rect.left - origin.left); top = Math.min(top, rect.top - origin.top);
      right = Math.max(right, rect.right - origin.left); bottom = Math.max(bottom, rect.bottom - origin.top);
    }
    for (const rect of clippedPseudoBounds ?? []) { left = Math.min(left, rect.left - origin.left); top = Math.min(top, rect.top - origin.top); right = Math.max(right, rect.right - origin.left); bottom = Math.max(bottom, rect.bottom - origin.top); }
    for (const item of clippedOutsideMarkers) {
      let clip: Element | undefined; let normalFlow = true;
      for (let element: Element | null = item; element && element !== clone; element = element.parentElement) {
        const computed = targetDocument.defaultView!.getComputedStyle(element);
        const original = originalForCopy.get(element);
        const scroll = original && sourceScroll.get(original);
        // Do not infer a clip through effects or coordinate systems whose visual
        // extent is not represented by the ancestor's border rectangle.
        const zoom = computed.getPropertyValue('zoom');
        const transformed = ['transform', 'translate', 'rotate', 'scale', 'perspective', 'offset-path'].some(name => { const value = computed.getPropertyValue(name); return value && value !== 'none'; });
        if (computed.position === 'fixed' || computed.position === 'sticky' || computed.filter !== 'none' || (computed.backdropFilter && computed.backdropFilter !== 'none') || transformed || (zoom && zoom !== '1' && zoom !== 'normal') || (scroll && (scroll.left !== 0 || scroll.top !== 0))) throw new Error('Cannot capture an outside list marker in the workflow scene without marker bounds.');
        const margin = computed.getPropertyValue('overflow-clip-margin');
        if (!clip && element !== item && normalFlow && ['block', 'flow-root'].includes(computed.display) && ['hidden', 'clip'].includes(computed.overflowX) && ['hidden', 'clip'].includes(computed.overflowY) && (!margin || margin === '0px')) clip = element;
        if (computed.position === 'absolute') normalFlow = false;
      }
      if (!clip) throw new Error('Cannot capture an outside list marker in the workflow scene without marker bounds.');
      const rect = clip.getBoundingClientRect();
      if (![rect.left, rect.top, rect.right, rect.bottom].every(Number.isFinite) || rect.width <= 0 || rect.height <= 0) throw new Error('Cannot capture an outside list marker in the workflow scene without marker bounds.');
      const clipBounds = [rect.left - origin.left, rect.top - origin.top, rect.right - origin.left, rect.bottom - origin.top];
      if (!clipBounds.every(Number.isFinite)) throw new Error('Cannot capture an outside list marker in the workflow scene without marker bounds.');
      left = Math.min(left, clipBounds[0]!); top = Math.min(top, clipBounds[1]!); right = Math.max(right, clipBounds[2]!); bottom = Math.max(bottom, clipBounds[3]!);
    }
    if (textShadows?.items.length && textShadowStylesStable()) {
      const current = collectWorkflowPseudoClipBoundsEach(clone, textShadows.items, pseudoScroll);
      for (let index = 0; index < current.length; index++) {
        const rect = current[index]; const initial = textShadows.clips[index];
        if (!rect || !initial || rect.left !== initial.left || rect.top !== initial.top || rect.right !== initial.right || rect.bottom !== initial.bottom) continue;
        left = Math.min(left, rect.left - origin.left); top = Math.min(top, rect.top - origin.top);
        right = Math.max(right, rect.right - origin.left); bottom = Math.max(bottom, rect.bottom - origin.top);
      }
    }
    for (const selector of options.measureClone.selectors) for (const element of clone.querySelectorAll(selector)) for (const visual of [element, ...element.querySelectorAll('*')]) {
      const rect = visual.getBoundingClientRect(); if (!(rect.width > 0 && rect.height > 0)) continue;
      left = Math.min(left, rect.left - origin.left); top = Math.min(top, rect.top - origin.top); right = Math.max(right, rect.right - origin.left); bottom = Math.max(bottom, rect.bottom - origin.top);
    }
    for (const proxy of [...pseudoProxies, ...passiveElements]) {
      const rect = proxy.getBoundingClientRect(); if (!(rect.width > 0 && rect.height > 0)) continue;
      left = Math.min(left, rect.left - origin.left); top = Math.min(top, rect.top - origin.top); right = Math.max(right, rect.right - origin.left); bottom = Math.max(bottom, rect.bottom - origin.top);
    }
    for (const proxy of mixedProxies) {
      const range = targetDocument.createRange(); range.selectNodeContents(proxy);
      for (const rect of range.getClientRects()) {
        if (!(rect.width > 0 && rect.height > 0)) continue;
        left = Math.min(left, rect.left - origin.left); top = Math.min(top, rect.top - origin.top); right = Math.max(right, rect.right - origin.left); bottom = Math.max(bottom, rect.bottom - origin.top);
      }
      range.detach();
    }
    measuredBounds = { x: left, y: top, width: right - left, height: bottom - top };
    for (const proxy of pseudoProxies) proxy.remove(); suppression.remove();
    if (clippedItems.length) {
      const finalBounds = collectWorkflowPseudoClipBoundsEach(clone, clippedItems.map(item => ({ ...item, style: pseudoStyle(item) })), pseudoScroll);
      if (clippedItems.some(item => pseudoStyle(item) !== clippedStyles.get(item)) || finalBounds.some((rect, index) => !rect || rect.left !== clippedPseudoBounds[index]!.left || rect.top !== clippedPseudoBounds[index]!.top || rect.right !== clippedPseudoBounds[index]!.right || rect.bottom !== clippedPseudoBounds[index]!.bottom)) throw new Error('Clipped generated content changed during scene measurement.');
    }

    if (shadowGeometry.size) {
      if (hiddenShadowImageSources.size && (sourceChanged || sourceObserver?.takeRecords().length || !scene.isConnected)) throw new Error('Hidden shadow image source changed during scene capture.');
      const sourceOrigin = hiddenShadowImageSources.size ? scene.getBoundingClientRect() : undefined;
      for (const [source, snapshot] of hiddenShadowImageSources) {
        const live = view.getComputedStyle(source); const rect = source.getBoundingClientRect(); const expected = shadowGeometry.get(source);
        const measured = sourceOrigin && [rect.left - sourceOrigin.left, rect.top - sourceOrigin.top, rect.width, rect.height];
        const inactivePseudos = (['::before', '::after'] as const).every(pseudo => {
          const value = view.getComputedStyle(source, pseudo).content;
          return !value || value === 'none' || value === 'normal';
        });
        if (!source.isConnected || live.visibility !== 'hidden' || !inactivePseudos || (source.currentSrc || source.src) !== snapshot.src || source.naturalWidth !== snapshot.width || source.naturalHeight !== snapshot.height || source.complete !== snapshot.complete || !expected || JSON.stringify(measured) !== JSON.stringify(expected.rect)) throw new Error('Hidden shadow image source changed during scene capture.');
      }
      for (const [image, hiddenBy] of hiddenShadowImages) {
        const style = targetDocument.defaultView!.getComputedStyle(image);
        const property = hiddenBy === 'display' ? 'display' : 'visibility';
        const expected = hiddenBy === 'display' ? 'none' : 'hidden';
        const inactivePseudos = hiddenBy === 'display' || (['::before', '::after'] as const).every(pseudo => {
          const value = targetDocument.defaultView!.getComputedStyle(image, pseudo).content;
          return !value || value === 'none' || value === 'normal';
        });
        if (!clone.contains(image) || style.getPropertyValue(property) !== expected || image.style.getPropertyValue(property) !== expected || image.style.getPropertyPriority(property) !== 'important' || !inactivePseudos || image.hasAttribute('src') || image.hasAttribute('srcset') || image.hasAttribute('sizes')) throw new Error('Hidden shadow image changed during scene capture.');
      }
      const shadowOrigin = clone.getBoundingClientRect();
      const measure = (rect: DOMRect) => [rect.left - shadowOrigin.left, rect.top - shadowOrigin.top, rect.width, rect.height];
      for (const [source, expected] of shadowGeometry) {
        const copy = copyForOriginal.get(source);
        if (!copy || !clone.contains(copy)) throw new Error('Shadow renderer changed during scene measurement.');
        const text = expected.host || shadowReplacements.has(source) ? [] : [...copy.childNodes].filter(node => node.nodeType === 3).map(node => { const range = targetDocument.createRange(); range.selectNode(node); const rects = [...range.getClientRects()].map(measure); range.detach(); return rects; });
        if ((targetDocument.defaultView!.getComputedStyle(copy).display !== 'contents') !== expected.box || JSON.stringify({ rect: expected.box ? measure(copy.getBoundingClientRect()) : [0, 0, 0, 0], text, host: expected.host, box: expected.box }) !== JSON.stringify(expected)) throw new Error(`Cannot preserve shadow renderer geometry in the workflow scene (${source.localName}).`);
      }
      // Range rectangles describe advances, not glyph ink. Only use a proven
      // ancestor clip as an ink bound; italic and other glyphs can overhang.
      if (shadowReplacements.size) {
        const replacementCopies = new WeakSet<Element>(); const expectedOwners = new WeakMap<Element, Element>();
        for (const source of shadowReplacements) { const copy = copyForOriginal.get(source); if (copy) replacementCopies.add(copy); }
        for (const [source, owner] of shadowSuppressed) {
          const copy = copyForOriginal.get(source); const ownerCopy = copyForOriginal.get(owner);
          if (!copy || !ownerCopy) throw new Error('Suppressed shadow content changed during scene capture.');
          expectedOwners.set(copy, ownerCopy);
        }
        const pending: { element: Element; owner: Element | null }[] = [{ element: clone, owner: null }];
        while (pending.length) {
          const { element, owner } = pending.pop()!; const expectedOwner = expectedOwners.get(element);
          if (expectedOwner && (expectedOwner !== owner || element.getClientRects().length)) throw new Error('Suppressed shadow content changed during scene capture.');
          let nextOwner = owner;
          if (replacementCopies.has(element)) {
            const style = targetDocument.defaultView!.getComputedStyle(element);
            if (style.display === 'contents' || !element.getClientRects().length || !isCssContentImage(style.content)) throw new Error('Suppressed shadow content changed during scene capture.');
            nextOwner = element;
          }
          for (const child of element.children) pending.push({ element: child, owner: nextOwner });
        }
      }
      const textOwners = [...shadowOriginals].filter(source => !shadowSuppressed.has(source) && !shadowReplacements.has(source) && !shadowHosts.has(source) && [...(slottedNodes.get(source) ?? source.childNodes)].some(node => node.nodeType === 3 && !!node.textContent?.trim()));
      const clipItems = textOwners.map(source => {
        const copy = copyForOriginal.get(source)!; const computed = targetDocument.defaultView!.getComputedStyle(copy); const declaration = targetDocument.createElement('span').style;
        setWorkflowStyleDeclarations(declaration, Array.from({ length: computed.length }, (_, index) => { const name = computed.item(index); return [name, computed.getPropertyValue(name), computed.getPropertyPriority(name)] as const; }));
        return { copy, style: declaration.cssText };
      });
      const textClips = collectWorkflowPseudoClipBoundsEach(clone, clipItems, pseudoScroll);
      if (textClips.some(rect => !rect)) throw new Error('Cannot bound shadow renderer text ink in the workflow scene.');
      let left = measuredBounds.x; let top = measuredBounds.y; let right = left + measuredBounds.width; let bottom = top + measuredBounds.height;
      for (const record of shadowGeometry.values()) for (const rect of [record.rect, ...record.text.flat()]) { const [x, y, width, height] = rect as [number, number, number, number]; if (![x, y, width, height].every(Number.isFinite)) throw new Error('Cannot measure shadow renderer bounds.'); if (width <= 0 || height <= 0) continue; left = Math.min(left, x); top = Math.min(top, y); right = Math.max(right, x + width); bottom = Math.max(bottom, y + height); }
      for (const clip of textClips) { const [x, y, width, height] = measure(clip!); if (![x, y, width, height].every(Number.isFinite)) throw new Error('Cannot measure shadow renderer bounds.'); left = Math.min(left, x!); top = Math.min(top, y!); right = Math.max(right, x! + width!); bottom = Math.max(bottom, y! + height!); }
      if (![right - left, bottom - top].every(Number.isFinite)) throw new Error('Cannot measure shadow renderer bounds.');
      measuredBounds = { x: left, y: top, width: right - left, height: bottom - top };
    }
    if (options.prepareMeasuredClone) {
      verifyListCounterClone();
      // Projection may expose an unprocessed replacement or add one. Its CSS
      // image must not reach the SVG without first passing resource resolution.
      const projectionStyles = new WeakMap<Element, CSSStyleDeclaration>();
      const styleOf = (element: Element): CSSStyleDeclaration => {
        let style = projectionStyles.get(element);
        if (!style) { style = targetDocument.defaultView!.getComputedStyle(element); projectionStyles.set(element, style); }
        return style;
      };
      const suppressedDescendants = new WeakMap<Element, boolean>();
      const descendantsSuppressed = (element: Element | null): boolean => {
        const path: Element[] = []; let current = element; const boundary = clone.parentElement;
        while (current && current !== boundary && !suppressedDescendants.has(current)) { path.push(current); current = current.parentElement; }
        let suppressed = current && current !== boundary ? suppressedDescendants.get(current) ?? false : false;
        while (path.length) {
          const item = path.pop()!; const style = styleOf(item);
          suppressed ||= style.display === 'none' || style.opacity === '0' || style.getPropertyValue('content-visibility') === 'hidden' || (style.display !== 'contents' && isCssContentImage(style.content));
          suppressedDescendants.set(item, suppressed);
        }
        return suppressed;
      };
      const projectedElements = clone.querySelectorAll('*');
      for (let index = -1; index < projectedElements.length; index++) {
        const element = index < 0 ? clone : projectedElements[index]!;
        if (element.namespaceURI !== 'http://www.w3.org/1999/xhtml' || cssResourceStyles.get(element)?.get('content') !== undefined) continue;
        const computed = styleOf(element);
        if (computed.display !== 'contents' && isUnsupportedCssContentImage(computed.content)) throw new Error('Cannot capture this CSS content image in the workflow scene.');
        if (!isCssContentResource(computed.content) || computed.display === 'contents' || computed.visibility === 'hidden' || computed.visibility === 'collapse') continue;
        const suppressed = computed.display === 'none' || computed.opacity === '0' || computed.getPropertyValue('content-visibility') === 'hidden' || descendantsSuppressed(element.parentElement);
        if (!suppressed) throw new Error('CSS image resource changed during scene capture.');
      }
    }
    clone.remove(); signal?.throwIfAborted();
  }
  verifyShadowSvg();
  if (shadowExternalUseCss.some(css => !css.unchanged())) throw new Error('External shadow SVG use styles changed during capture.');
  if (hasSourceScroll && !options.measureClone) restoreWorkflowScroll(clone, originalForCopy, sourceScroll, sourceRects, sourceChildren, elementStyles, pseudoStyles, false);
  if (hasShadow && [...clone.querySelectorAll('style,link[rel~="stylesheet" i]')].some(element => element !== generatedSceneStyle)) throw new Error('Cannot preserve shadow renderer style isolation after clone projection.');
  Object.assign(clone.style, {
    position: 'absolute', left: `${-measuredBounds.x}px`, top: `${-measuredBounds.y}px`, right: 'auto', bottom: 'auto',
    transform: 'none', transformOrigin: '0 0', overflow: 'visible',
  });
  // Declarative definitions rely on the absence of author stylesheet rules.
  // Clone callbacks may have added one while an async resource was pending.
  if (declarativeSvgUse) {
    if (!declarativeUseCss?.unchanged()) throw new Error('Cannot preserve declarative SVG use after source stylesheets changed.');
    if (targetDocument !== doc && (targetDocument.styleSheets.length > 0 || (targetDocument.adoptedStyleSheets?.length ?? 0) > 0)) throw new Error('Cannot preserve declarative SVG use with a measurement stylesheet.');
    for (const style of clone.querySelectorAll('style, link[rel~="stylesheet" i]')) if (style !== generatedSceneStyle) throw new Error('Cannot preserve declarative SVG use with a clone stylesheet.');
    if (generatedSceneStyle && (!clone.contains(generatedSceneStyle) || generatedSceneStyle.textContent !== generatedSceneStyleText)) throw new Error('Cannot preserve declarative SVG use after generated styles changed.');
  }
  if (!verifySvgUseClone()) throw new Error('SVG use references or definitions changed during scene capture.');
  if (blankSelects.some(({ select }) => select === clone || clone.contains(select))) {
    if ((options.fontCss !== undefined && !selectSafeFontCss(options.fontCss, targetDocument)) || (generatedSceneStyle && (!clone.contains(generatedSceneStyle) || generatedSceneStyle.textContent !== generatedSceneStyleText))) throw new Error('Cannot preserve an unselected select with this style context in the workflow scene.');
    for (const style of clone.querySelectorAll('style, link[rel~="stylesheet" i]')) {
      if (style === generatedSceneStyle) continue;
      if (style.localName !== 'style' || !selectSafeFontCss(style.textContent ?? '', targetDocument)) throw new Error('Cannot preserve an unselected select with this style context in the workflow scene.');
    }
    for (const { select, blank } of blankSelects) if (select === clone || clone.contains(select)) {
      if (blank.parentElement !== select || blank.attributes.length !== 2 || !blank.hasAttribute('hidden') || !blank.hasAttribute('selected') || blank.textContent !== '' || [...select.querySelectorAll('option')].some(option => option !== blank && option.hasAttribute('selected'))) throw new Error('Unselected select changed during scene capture.');
    }
  }
  for (const [element, properties] of cssResourceStyles) if (element === clone || clone.contains(element)) for (const [name, expected] of properties) {
    if (expected !== undefined && (element as HTMLElement | SVGElement).style.getPropertyValue(name) !== expected) throw new Error('CSS image resource changed during scene capture.');
    if (name === 'content' && expected !== undefined && (element as HTMLElement | SVGElement).style.getPropertyPriority(name) !== contentPriorities.get(element)) throw new Error('CSS image resource changed during scene capture.');
  }
  if (options.resolveCanvasSnapshot && (sourceChanged || sourceObserver?.takeRecords().length || !scene.isConnected)) throw new Error('Canvas snapshot source changed during scene capture.');
  for (const [copy, expected] of canvasSnapshotClones) {
    if (copy !== clone && !clone.contains(copy)) throw new Error('Canvas snapshot clone changed during scene capture.');
    const dimensions = canvasSnapshotDimensions.get(expected.source)!;
    if (copy.parentNode !== expected.parent || copy.getAttribute('src') !== expected.src || canvasCloneGeometry(copy) !== expected.geometry) throw new Error('Canvas snapshot clone changed during scene capture.');
    if (expected.source.width !== dimensions.width || expected.source.height !== dimensions.height) throw new Error('Canvas snapshot source changed during scene capture.');
  }
  if (options.resolveImageSnapshot && (sourceChanged || sourceObserver?.takeRecords().length || !scene.isConnected)) throw new Error('Image snapshot source changed during scene capture.');
  for (const [copy, expected] of imageSnapshotClones) {
    if (copy !== clone && !clone.contains(copy)) continue;
    const style = (copy as HTMLElement).style;
    if (copy.parentNode !== expected.parent || copy.getAttribute('src') !== expected.src || copy.getAttribute('srcset') !== expected.srcset || copy.hasAttribute('sizes') || style.getPropertyValue('content') !== expected.content || style.getPropertyPriority('content') !== expected.priority) throw new Error('Image snapshot clone changed during scene capture.');
    const source = expected.source as HTMLImageElement; const dimensions = imageSnapshotDimensions.get(source)!;
    if ((source.currentSrc || source.src) !== imageSource.get(source) || source.naturalWidth !== dimensions.width || source.naturalHeight !== dimensions.height) throw new Error('Image snapshot source changed during scene capture.');
  }
  // A callback can retain the clone and mutate it while resource resolvers run.
  // Recheck immediately before serialization even without a measurement stage.
  if (options.prepareClone || options.prepareMeasuredClone) verifyListCounterClone();
  // Projection callbacks can introduce password controls or replace their
  // values after the initial scrub; never serialize those values in SVG.
  for (const element of [clone, ...clone.querySelectorAll('input')]) {
    if (element.localName !== 'input' || element.namespaceURI !== 'http://www.w3.org/1999/xhtml') continue;
    const input = element as HTMLInputElement; if (input.type !== 'password') continue;
    const attribute = input.getAttribute('value');
    const value = originalForCopy.has(input) ? attribute : input.value;
    if (value !== null && (attribute !== null || value !== '')) {
      const masked = maskPasswordValue(value); if (attribute !== masked) input.setAttribute('value', masked);
    }
  }
  const svg = targetDocument.createElementNS('http://www.w3.org/2000/svg', 'foreignObject');
  svg.setAttribute('x', String(measuredBounds.x)); svg.setAttribute('y', String(measuredBounds.y));
  svg.setAttribute('width', String(measuredBounds.width)); svg.setAttribute('height', String(measuredBounds.height));
  const wrapper = targetDocument.createElementNS('http://www.w3.org/1999/xhtml', 'div') as HTMLElement;
  Object.assign(wrapper.style, { width: `${measuredBounds.width}px`, height: `${measuredBounds.height}px`, position: 'relative', overflow: 'visible' });
  if (fontCss) {
    const fontStyle = targetDocument.createElementNS('http://www.w3.org/1999/xhtml', 'style');
    fontStyle.textContent = fontCss;
    wrapper.append(fontStyle);
  }
  wrapper.append(clone); svg.append(wrapper);
  return { sceneSvg: new view.XMLSerializer().serializeToString(svg), extraBounds: [measuredBounds], fontFallback: automaticFonts?.fallback === true ? true : options.fontFallback ?? null, deferredMarkers };
  } finally { sourceObserver?.disconnect(); sandbox?.remove(); }
}
