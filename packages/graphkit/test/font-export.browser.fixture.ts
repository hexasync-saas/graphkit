import { captureWorkflowScene } from '../src/scene-snapshot.js';
const result = document.querySelector<HTMLElement>('#result')!;
void (async () => {
  try {
    const style = document.createElement('style'); style.textContent = '@font-face { font-family: WorkflowExportVietnamese; src: url(/vietnamese.woff2) format("woff2"); font-weight: 400; } @font-face { font-family: WorkflowExportVietnamese; src: url(/missing-font.woff2) format("woff2"); font-weight: 700; }'; document.head.append(style);
    const scene = document.querySelector<HTMLElement>('#host')!; scene.style.fontFamily = 'WorkflowExportVietnamese'; scene.textContent = 'Tiếng Việt: chữ, đường';
    await document.fonts.load('400 16px WorkflowExportVietnamese', scene.textContent);
    if (![...document.fonts].some(face => face.family === 'WorkflowExportVietnamese' && face.status === 'loaded')) throw Error('Vietnamese font did not load');
    const capture = await captureWorkflowScene(scene, { bounds: { x: 0, y: 0, width: 800, height: 600 }, measureClone: { width: 800, height: 600, selectors: [] } });
    const originalFetch = window.fetch;
    window.fetch = async () => new Response(null, { status: 503 });
    let failedFallback: boolean | null;
    try { failedFallback = (await captureWorkflowScene(scene, { bounds: { x: 0, y: 0, width: 800, height: 600 } })).fontFallback; }
    finally { window.fetch = originalFetch; }
    const shadowResults: boolean[] = [];
    for (const mode of ['open', 'closed'] as const) {
      const host = document.createElement('div'); document.body.append(host);
      const shadow = host.attachShadow({ mode }); const content = document.createElement('div');
      content.style.fontFamily = 'WorkflowExportVietnamese'; content.textContent = 'Tiếng Việt'; shadow.append(content);
      const output = await captureWorkflowScene(content, { bounds: { x: 0, y: 0, width: 200, height: 50 } });
      shadowResults.push(output.sceneSvg.includes('data:application/octet-stream;base64,')); host.remove();
    }
    const adopted = new CSSStyleSheet(); adopted.replaceSync('@font-face { font-family: WorkflowAdoptedVietnamese; src: url(/vietnamese.woff2) format("woff2"); }');
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, adopted];
    await document.fonts.load('16px WorkflowAdoptedVietnamese', 'Tiếng Việt');
    const adoptedOutput = await captureWorkflowScene(scene, { bounds: { x: 0, y: 0, width: 800, height: 600 } });
    const adoptedEmbedded = adoptedOutput.sceneSvg.includes('WorkflowAdoptedVietnamese');
    document.adoptedStyleSheets = document.adoptedStyleSheets.filter(sheet => sheet !== adopted);
    const subsets = document.createElement('style');
    subsets.textContent = '@font-face { font-family: WorkflowSubset; src: url(/vietnamese.woff2); unicode-range: U+1E00-1EFF; } @font-face { font-family: WorkflowSubset; src: url(/missing-font.woff2); unicode-range: U+0000-007F; }';
    document.head.append(subsets); await document.fonts.load('16px WorkflowSubset', 'ệ');
    const subsetCapture = await captureWorkflowScene(scene, { bounds: { x: 0, y: 0, width: 800, height: 600 } });
    const subsetEmbedded = subsetCapture.sceneSvg.includes('WorkflowSubset') && subsetCapture.sceneSvg.includes('1E00-1EFF');
    const subsetFallback = subsetCapture.fontFallback; subsets.remove();
    result.textContent = JSON.stringify({ embedded: capture.sceneSvg.includes('data:application/octet-stream;base64,'), fallback: capture.fontFallback, failedFallback, text: capture.sceneSvg.includes('Tiếng Việt'), shadowResults, adoptedEmbedded, subsetEmbedded, subsetFallback });
  } catch (error) { result.textContent = `error ${String(error)}`; }
})();
