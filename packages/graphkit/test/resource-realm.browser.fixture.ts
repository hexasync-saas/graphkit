import { captureWorkflowScene } from '../src/scene-snapshot.js';
const result = document.querySelector<HTMLElement>('#result')!;
void (async () => {
  const frame = document.createElement('iframe'); document.body.append(frame); const child = frame.contentWindow!; const doc = frame.contentDocument!;
  const parentFetch = window.fetch; const childFetch = child.fetch; let parentCalls = 0; const childUrls: string[] = [];
  try {
    const style = doc.createElement('style'); style.textContent = '@font-face{font-family:RealmFixture;src:url(/font.woff2)}'; doc.head.append(style);
    const scene = doc.createElement('div'); scene.style.fontFamily = 'RealmFixture'; scene.textContent = 'Sample text'; const image = doc.createElement('img'); image.src = '/logo.png'; scene.append(image); doc.body.append(scene);
    await Promise.all([doc.fonts.load('16px RealmFixture'), image.decode()]); const before = scene.outerHTML;
    window.fetch = (() => { parentCalls++; return Promise.reject(new Error('parent fetch used')); }) as typeof fetch;
    child.fetch = ((input: RequestInfo | URL, init?: RequestInit) => { childUrls.push(String(input)); return childFetch.call(child, input, init); }) as typeof fetch;
    const captured = await captureWorkflowScene(scene, { bounds: { x: 0, y: 0, width: 200, height: 80 } });
    const imageFetched = childUrls.some(url => url.endsWith('/logo.png')); const fontFetched = childUrls.some(url => url.endsWith('/font.woff2'));
    let hostCalls = 0; childUrls.length = 0;
    const withResolver = await captureWorkflowScene(scene, { bounds: { x: 0, y: 0, width: 200, height: 80 }, resolveImage: () => { hostCalls++; return Promise.resolve('data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYGBgAAAABQABpfZFQAAAAABJRU5ErkJggg=='); } });
    result.textContent = JSON.stringify({ parentCalls, imageFetched, fontFetched, fontEmbedded: captured.sceneSvg.includes('data:application/octet-stream;base64,'), imageEmbedded: captured.sceneSvg.includes('data:image/png;base64,'), hostCalls, hostImageEmbedded: withResolver.sceneSvg.includes('data:image/png;base64,'), hostImageFetched: childUrls.some(url => url.endsWith('/logo.png')), unchanged: before === scene.outerHTML });
  } catch (error) { result.textContent = `error ${String(error)}`; } finally { window.fetch = parentFetch; child.fetch = childFetch; frame.remove(); }
})();
