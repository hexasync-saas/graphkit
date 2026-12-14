import { createWorkflowImageFetcher } from '../src/scene-image-fetch.js';

async function run() {
  const nativeFetch = window.fetch; const signals: (AbortSignal | null | undefined)[] = [];
  window.fetch = (input, init) => { if (String(input).endsWith('/slow.png')) signals.push(init?.signal); return nativeFetch.call(window, input, init); };
  const resolve = createWorkflowImageFetcher(window);
  const first = new AbortController(); const second = new AbortController();
  const url = new URL('/slow.png', location.href).href;
  const one = resolve(url, first.signal); const two = resolve(url, second.signal);
  const deadline = Date.now() + 5000;
  while (Number(await (await fetch('/slow-count', { cache: 'no-store' })).text()) < 1) {
    if (Date.now() > deadline) throw new Error('Image request did not reach the server');
    await new Promise(resolve => setTimeout(resolve, 10));
  }
  const reason = new Error('first cancelled'); first.abort(reason);
  await fetch('/release', { cache: 'no-store' });
  const aborted = await one.then(() => false, error => error === reason);
  const secondImage = await two;
  const retryImage = await resolve(url);
  const afterAbort = await resolve(url, first.signal).then(() => false, error => error === reason);
  const flaky = new URL('/flaky.png', location.href).href;
  const failed = await resolve(flaky, second.signal).then(() => false, () => true);
  const recovered = await resolve(flaky, second.signal);
  document.querySelector('#result')!.textContent = JSON.stringify({ aborted, afterAbort, secondImage, retryImage, failed, recovered, independent: signals[0] === first.signal && signals[1] === second.signal });
}
run().catch(error => { document.querySelector('#result')!.textContent = `error ${error.stack ?? error}`; });
