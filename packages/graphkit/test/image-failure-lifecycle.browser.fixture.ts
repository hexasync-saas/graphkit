import { captureWorkflowScene } from '../src/scene-snapshot.js';
const result = document.querySelector<HTMLElement>('#result')!;
void (async () => {
  try {
    const scene = document.querySelector<HTMLElement>('#host')!;
    const style = document.createElement('style'); style.textContent = '[data-counter]::before {content:counter(item)}'; document.head.append(style);
    const first = document.createElement('div'); first.style.width = '30px'; first.style.height = '30px'; first.style.backgroundImage = 'url("https://images.invalid/failed.png")';
    const later = document.createElement('div'); later.dataset.counter = ''; scene.append(first, later);
    const failure = new Error('image resolver failed'); let unhandled = 0; const listener = (event: PromiseRejectionEvent) => { unhandled++; event.preventDefault(); }; window.addEventListener('unhandledrejection', listener);
    let finish!: (error: Error) => void; let started!: () => void; const startedPromise = new Promise<void>(resolve => { started = resolve; }); const paused = new Promise<string>((_resolve, reject) => { finish = reject; });
    const capture = captureWorkflowScene(scene, { bounds: { x: 0, y: 0, width: 100, height: 100 }, resolveImage: () => Promise.reject(failure), resolveGeneratedText: async () => { started(); return paused; } });
    let settled = false; const observed = capture.then(() => false, error => error === failure).finally(() => { settled = true; });
    await startedPromise; await new Promise(resolve => setTimeout(resolve, 80)); const failedPromptly = settled; finish(new Error('late host failure')); const propagated = await observed; await new Promise(resolve => setTimeout(resolve, 30));
    window.removeEventListener('unhandledrejection', listener); style.remove();
    result.textContent = JSON.stringify({ propagated, unhandled, failedPromptly });
  } catch (error) { result.textContent = `error ${String(error)}`; }
})();
