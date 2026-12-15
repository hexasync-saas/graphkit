import { captureWorkflowScene } from '../src/scene-snapshot.js';
import { createBrowserPngRasterizer } from '../src/export-png.js';

document.body.innerHTML = '<style>body{margin:0}.scene{position:absolute;left:0;width:250px;height:80px;background:white}.host{width:160px;height:40px;overflow:hidden}</style><pre id="result" hidden></pre>';
void (async () => {
  const mode = document.documentElement.dataset.mode ?? 'img';
  const content = mode === 'gradient' ? 'linear-gradient(red, blue)' : mode === 'crossfade' ? '-webkit-cross-fade(url(/replacement.png),url(/logo.png),50%)' : 'url(/replacement.png)';
  const output: unknown[] = [];
  for (const [index, slotted] of [false, true].entries()) {
    const scene = document.createElement('div'); scene.className = 'scene'; scene.style.top = `${index * 100}px`;
    const host = document.createElement('div'); host.className = 'host'; scene.append(host); document.body.append(scene);
    const shadow = host.attachShadow({ mode: 'open' });
    const isDiv = mode === 'div' || mode === 'descendants' || mode === 'descendants-hooks' || mode === 'direct-text' || mode === 'nested' || mode === 'contents'; const tag = isDiv ? 'div' : 'img';
    shadow.innerHTML = `<style>:host{font:16px sans-serif}${slotted ? '::slotted(.visual)' : '.visual'}{${mode === 'contents' ? 'display:contents;' : ''}width:12px;height:12px;content:${content}}</style><div>${slotted ? '<slot name="image"></slot>' : `<${tag} class="visual"${isDiv ? '' : ` src="${mode === 'missing' || mode === 'csp' ? '/missing.png' : '/logo.png'}"`}>${mode === 'descendants' || mode === 'descendants-hooks' ? '<span>hidden</span>' : mode === 'direct-text' || mode === 'contents' ? 'visible or hidden text' : mode === 'nested' ? '<span style="transform:translate(100px,50px)"><i>hidden</i></span>' : ''}</${tag}>`}<span> Caption</span></div>`;
    let source: HTMLElement;
    if (slotted) {
      source = document.createElement(tag); source.className = 'visual'; source.slot = 'image'; if (mode === 'descendants' || mode === 'descendants-hooks') source.innerHTML = '<span>hidden</span>'; if (mode === 'direct-text' || mode === 'contents') source.textContent = 'visible or hidden text'; if (mode === 'nested') source.innerHTML = '<span style="transform:translate(100px,50px)"><i>hidden</i></span>';
      if (source instanceof HTMLImageElement) source.src = mode === 'missing' || mode === 'csp' ? '/missing.png' : '/logo.png';
      host.append(source);
    } else source = shadow.querySelector<HTMLElement>('.visual')!;
    if (source instanceof HTMLImageElement) await source.decode().catch(() => {});
    if (mode === 'abort') {
      const controller = new AbortController(); let ready!: () => void;
      const started = new Promise<void>(resolve => { ready = resolve; });
      const pending = captureWorkflowScene(scene, { bounds: { x: 0, y: 0, width: 250, height: 80 }, measureClone: { width: 250, height: 80, selectors: [] }, signal: controller.signal, resolveImage: () => { ready(); return new Promise<string>(() => {}); } });
      await started; controller.abort(new Error('cancelled')); let failure = '';
      try { await pending; } catch (error) { failure = String(error); }
      if (!failure.includes('cancelled') || document.querySelector('iframe') || !getComputedStyle(source).content.includes('/replacement.png')) throw new Error('Abort did not preserve the source and clean up.');
      document.querySelector('#result')!.textContent = JSON.stringify({ abort: true }); return;
    }
    let cloneImage: HTMLElement | undefined;
    const options = mode === 'mutation' ? {
      prepareClone: (clone: HTMLElement) => { cloneImage = clone.querySelector<HTMLElement>('.visual')!; },
      resolveImage: async () => { cloneImage!.style.content = 'url(/other.png)'; return 'data:image/png;base64,iVBORw0KGgo='; },
    } : mode === 'descendants-hooks' ? { prepareClone: () => {} } : {};
    let capture;
    try { capture = await captureWorkflowScene(scene, { bounds: { x: 0, y: 0, width: 250, height: 80 }, measureClone: { width: 250, height: 80, selectors: [] }, ...options }); }
    catch (error) {
      if (mode === 'csp' && String(error).includes('Cannot verify a CSS content image') || mode === 'mutation' && String(error).includes('CSS image resource changed') || mode === 'descendants-hooks' && String(error).includes('CSS-replaced shadow element with descendants')) { document.querySelector('#result')!.textContent = JSON.stringify({ rejected: true }); return; }
      throw error;
    }
    if (mode === 'csp' || mode === 'mutation' || mode === 'descendants-hooks') throw new Error('Expected capture to reject.');
    if (mode !== 'contents' && (capture.sceneSvg.includes('/replacement.png') || capture.sceneSvg.includes('/logo.png'))) throw new Error('Shadow image resource was not embedded.');
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="250" height="80">${capture.sceneSvg}</svg>`;
    const raster = new Image(); raster.src = URL.createObjectURL(await createBrowserPngRasterizer(document)(svg, 250, 80));
    Object.assign(raster.style, { position: 'absolute', left: '300px', top: `${index * 100}px` }); document.body.append(raster); await raster.decode();
    output.push({ slotted, sourceContent: getComputedStyle(source).content });
  }
  await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  document.querySelector('#result')!.textContent = JSON.stringify(output);
})().catch(error => { document.querySelector('#result')!.textContent = 'error ' + String(error); });
