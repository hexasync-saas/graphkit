import { captureWorkflowScene } from '../src/scene-snapshot.js';
const result = document.querySelector<HTMLElement>('#result')!;
void (async () => {
  try {
    const scene = document.querySelector<HTMLElement>('#host')!;
    const img = document.createElement('img'); img.src = '/logo.png'; scene.append(img);
    const bg = document.createElement('div'); bg.style.backgroundImage = 'url(/logo.png)'; bg.style.width = '30px'; bg.style.height = '30px'; scene.append(bg);
    await img.decode();
    const before = scene.innerHTML;
    const snapshot = await captureWorkflowScene(scene, { bounds: { x: 0, y: 0, width: 100, height: 100 } });
    let calls = 0;
    const explicit = await captureWorkflowScene(scene, { bounds: { x: 0, y: 0, width: 100, height: 100 }, resolveImage: async () => { calls++; return 'data:image/png;base64,QUJD'; } });
    let missing = false; await new Promise<void>(resolve => { img.onerror = () => resolve(); img.src = '/missing.png'; });
    try { await captureWorkflowScene(scene, { bounds: { x: 0, y: 0, width: 100, height: 100 } }); } catch { missing = true; }
    result.textContent = JSON.stringify({ embedded: snapshot.sceneSvg.includes('data:image/png;base64,'), keptSource: before.includes('src="/logo.png"'), explicit: explicit.sceneSvg.includes('data:image/png;base64,QUJD'), calls, missing });
  } catch (error) { result.textContent = `error ${String(error)}`; }
})();
