import { captureWorkflowScene } from '../src/scene-snapshot.js';
const result = document.querySelector<HTMLElement>('#result')!;
void (async () => {
  const styles: HTMLStyleElement[] = [];
  try {
    const scene = document.querySelector<HTMLElement>('#host')!; scene.textContent = 'Tiếng Việt: đường'; const outcomes = [];
    for (const [family, source] of [['WorkflowFirst', 'url(/vietnamese.woff2) format("woff2"), url(/missing-font.woff2) format("woff2")'], ['WorkflowSecond', 'url(/missing-font.woff2) format("woff2"), url(/vietnamese.woff2) format("woff2")']] as const) {
      const style = document.createElement('style'); style.textContent = `@font-face{font-family:${family};src:${source}}`; document.head.append(style); styles.push(style);
      scene.style.fontFamily = family; await document.fonts.load(`16px ${family}`, scene.textContent);
      const captured = await captureWorkflowScene(scene, { bounds: { x: 0, y: 0, width: 800, height: 600 } });
      outcomes.push({ embedded: captured.sceneSvg.includes(family) && captured.sceneSvg.includes('data:application/octet-stream;base64,'), missing: captured.sceneSvg.includes('/missing-font.woff2'), fallback: captured.fontFallback });
    }
    result.textContent = JSON.stringify(outcomes);
  } catch (error) { result.textContent = `error ${String(error)}`; } finally { styles.forEach(style => style.remove()); }
})();
