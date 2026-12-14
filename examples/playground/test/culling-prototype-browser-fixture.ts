import { createWorkflowCanvas } from '../../../packages/graphkit/src/canvas.js';
import { captureWorkflowScene } from '../../../packages/graphkit/src/scene-snapshot.js';
import { createBrowserPngRasterizer } from '../../../packages/graphkit/src/export-png.js';
import { captureWorkflowCullingExport } from '../../../packages/graphkit/src/viewport-culling.js';

/** Research fixture only; not a public culling or arbitrary renderer contract. */
export async function runCullingPrototype(host: HTMLElement, fontCss = '') {
  const doc = host.ownerDocument; const style = doc.createElement('style');
  style.textContent = fontCss + ' section[data-culling-theme="dark"] [data-culling-probe] [data-node-id="remote"] { color: rgb(123, 45, 67); font-family: CullProbe, monospace; } section[data-culling-theme="dark"] [data-node-id="remote"]::after { content: "CULLPSEUDO"; }';
  const link = doc.createElement('link'); link.rel = 'stylesheet'; link.href = 'data:text/css,' + encodeURIComponent('section[data-culling-theme="dark"] [data-node-id="remote"] { letter-spacing: 2px; }');
  const linked = new Promise<void>((resolve, reject) => { link.onload = () => resolve(); link.onerror = () => reject(new Error('Cannot load probe stylesheet.')); });
  doc.head.append(style, link); await linked; if (fontCss) await doc.fonts.load('16px CullProbe');
  const outer = doc.createElement('section'); outer.dataset.cullingTheme = 'light'; host.replaceWith(outer); outer.append(host); host.dataset.cullingProbe = '';
  const adopted = new CSSStyleSheet(); adopted.replaceSync('section[data-culling-theme="dark"] [data-node-id="remote"] { word-spacing: 3px; }');
  const priorSheets = doc.adoptedStyleSheets; doc.adoptedStyleSheets = [...priorSheets, adopted];
  const canvas = createWorkflowCanvas(host, { nodes: [
    { id: 'visible', label: 'Visible', position: { x: 0, y: 0 }, width: 120, height: 60 },
    { id: 'remote', label: 'Remote', position: { x: 500, y: 0 }, width: 120, height: 60, handles: [{ id: 'out', kind: 'source', side: 'right' }] },
  ], edges: [] });
  const root = host.querySelector<HTMLElement>('.graphkit-canvas')!;
  const scene = root.querySelector<HTMLElement>('[data-workflow-scene]')!;
  const remote = scene.querySelector<HTMLElement>('[data-node-id="remote"]')!;
  const priorBounds = canvas.getNodeBounds('remote');
  const proxy = doc.createElement('div'); proxy.dataset.cullingPrototypeProxy = 'remote';
  proxy.setAttribute('role', remote.getAttribute('role') ?? 'option'); proxy.setAttribute('aria-label', remote.getAttribute('aria-label') ?? ''); proxy.tabIndex = 0;
  const ensureMounted = (id: string) => { if (id === 'remote' && proxy.isConnected) proxy.replaceWith(remote); };
  const suspend = () => { proxy.setAttribute('aria-label', remote.getAttribute('aria-label') ?? ''); if (remote.isConnected) remote.replaceWith(proxy); };
  proxy.addEventListener('focus', () => { ensureMounted('remote'); remote.focus({ preventScroll: true }); });
  const keyboardHook = (event: KeyboardEvent) => { if (event.key === 'End') ensureMounted('remote'); };
  root.addEventListener('keydown', keyboardHook, true);
  suspend(); outer.dataset.cullingTheme = 'dark';
  const semanticIds = canvas.getSnapshot().nodes.map(node => node.id); const cachedBounds = canvas.getNodeBounds('remote');
  const visible = scene.querySelector<HTMLElement>('[data-node-id="visible"]')!; visible.focus();
  visible.dispatchEvent(new doc.defaultView!.KeyboardEvent('keydown', { key: 'End', bubbles: true, cancelable: true }));
  const endKeyReachedRemote = doc.activeElement === remote; visible.focus(); suspend();
  ensureMounted('remote'); canvas.focusNode('remote'); const apiReachedRemote = doc.activeElement === remote;
  visible.focus(); suspend(); root.removeEventListener('keydown', keyboardHook, true);
  // Isolate IDs; this bounded probe copies accessible inline, linked and adopted CSS.
  const iframe = doc.createElement('iframe'); iframe.setAttribute('sandbox', 'allow-same-origin'); iframe.setAttribute('aria-hidden', 'true'); iframe.tabIndex = -1;
  Object.assign(iframe.style, { position: 'fixed', left: '-10000px', top: '0', width: '800px', height: '600px', pointerEvents: 'none' });
  doc.body.append(iframe); const stage = iframe.contentDocument!;
  for (const sheet of doc.head.querySelectorAll('style, link[rel="stylesheet"]')) {
    const clone = stage.importNode(sheet, true) as HTMLElement;
    if (clone instanceof stage.defaultView!.HTMLLinkElement) {
      const loaded = new Promise<void>((resolve, reject) => { clone.onload = () => resolve(); clone.onerror = () => reject(new Error('Cannot load staged stylesheet.')); });
      stage.head.append(clone); await loaded;
    } else stage.head.append(clone);
  }
  stage.adoptedStyleSheets = doc.adoptedStyleSheets.map(sheet => { const copy = new stage.defaultView!.CSSStyleSheet(); copy.replaceSync([...sheet.cssRules].map(rule => rule.cssText).join('\n')); return copy; });
  if (fontCss) await stage.fonts.load('16px CullProbe');
  const stagedOuter = stage.importNode(outer.cloneNode(false), false) as HTMLElement;
  const stagedHost = stage.importNode(host.cloneNode(false), false) as HTMLElement;
  const stagedRoot = stage.importNode(root, true) as HTMLElement;
  const stagedScene = stagedRoot.querySelector<HTMLElement>('[data-workflow-scene]')!;
  stagedScene.querySelector('[data-culling-prototype-proxy="remote"]')!.replaceWith(stage.importNode(remote, true));
  stagedHost.append(stagedRoot); stagedOuter.append(stagedHost); stage.body.append(stagedOuter);
  const stagedRemote = stagedScene.querySelector<HTMLElement>('[data-node-id="remote"]')!;
  const stagedStyle = { color: stage.defaultView!.getComputedStyle(stagedRemote).color, font: stage.defaultView!.getComputedStyle(stagedRemote).fontFamily, letterSpacing: stage.defaultView!.getComputedStyle(stagedRemote).letterSpacing, wordSpacing: stage.defaultView!.getComputedStyle(stagedRemote).wordSpacing };
  let captured: string;
  try {
    const guarded = await captureWorkflowCullingExport({
      canCapture: () => { try { for (const sheet of doc.styleSheets) void sheet.cssRules; return true; } catch { return false; } },
      revision: () => `${canvas.graphState.getRevision?.()}:${outer.dataset.cullingTheme}`,
    }, () => captureWorkflowScene(stagedScene, { bounds: { x: 0, y: 0, width: 620, height: 60 }, fontCss, measureClone: { width: 800, height: 600, selectors: ['[data-node-id]'] } }));
    if (guarded.status !== 'captured') throw new Error(`Prototype capture ${guarded.status}.`);
    captured = guarded.value.sceneSvg;
  } finally { iframe.remove(); }
  proxy.focus(); const restoredFocus = doc.activeElement === remote; root.focus();
  const baseline = await captureWorkflowScene(scene, { bounds: { x: 0, y: 0, width: 620, height: 60 }, fontCss, measureClone: { width: 800, height: 600, selectors: ['[data-node-id]'] } });
  const rasterize = createBrowserPngRasterizer(doc);
  const pixels = async (content: string) => {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="700" height="100" viewBox="-20 -20 700 100">${content}</svg>`;
    const blob = await rasterize(svg, 700, 100); const bitmap = await doc.defaultView!.createImageBitmap(blob);
    const surface = doc.createElement('canvas'); surface.width = 700; surface.height = 100; const context = surface.getContext('2d')!; context.drawImage(bitmap, 0, 0); bitmap.close();
    return context.getImageData(0, 0, 700, 100).data;
  };
  const a = await pixels(captured); const b = await pixels(baseline.sceneSvg); let differentPixels = 0;
  for (let index = 0; index < a.length; index += 4) if (a[index] !== b[index] || a[index + 1] !== b[index + 1] || a[index + 2] !== b[index + 2] || a[index + 3] !== b[index + 3]) differentPixels++;
  const liveStyle = { color: doc.defaultView!.getComputedStyle(remote).color, font: doc.defaultView!.getComputedStyle(remote).fontFamily, letterSpacing: doc.defaultView!.getComputedStyle(remote).letterSpacing, wordSpacing: doc.defaultView!.getComputedStyle(remote).wordSpacing };
  const guard = { canCapture: () => true, revision: () => `${canvas.graphState.getRevision?.()}:${outer.dataset.cullingTheme}` };
  const stale = await captureWorkflowCullingExport(guard, async () => { canvas.graphState.updateNode('remote', { label: 'changed during export' }); return 'stale'; });
  const fallback = await captureWorkflowCullingExport({ ...guard, canCapture: () => false }, async () => 'unsafe');
  const result = { stale: stale.status, fallback: fallback.status, semanticIds, priorBounds, cachedBounds, exportedRemote: captured.includes('Remote'), exportedHandle: captured.includes('data-handle-id="out"'), exportedPseudo: captured.includes('CULLPSEUDO'), differentPixels, endKeyReachedRemote, apiReachedRemote, embeddedFont: captured.includes('data:font/woff2'), proxyName: proxy.getAttribute('aria-label'), restoredFocus, stagedStyle, liveStyle };
  canvas.destroy(); style.remove(); link.remove(); doc.adoptedStyleSheets = priorSheets; delete host.dataset.cullingProbe; outer.replaceWith(host); return result;
}

/** A browser probe; production must also establish reliable host invalidation. */
export async function probeCullingCrossOrigin(doc: Document, url: string) {
  const link = doc.createElement('link'); link.rel = 'stylesheet'; link.href = url;
  const loaded = new Promise<void>((resolve, reject) => { link.onload = () => resolve(); link.onerror = () => reject(new Error('Cross-origin probe stylesheet failed to load.')); });
  doc.head.append(link);
  try {
    await loaded; let captures = 0;
    const result = await captureWorkflowCullingExport({ revision: () => 1, canCapture: () => { try { for (const sheet of doc.styleSheets) void sheet.cssRules; return true; } catch { return false; } } }, async () => { captures++; return 'unexpected'; });
    return { status: result.status, captures };
  } finally { link.remove(); }
}
