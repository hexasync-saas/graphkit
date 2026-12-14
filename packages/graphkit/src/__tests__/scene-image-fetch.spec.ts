// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { createWorkflowImageFetcher } from '../scene-image-fetch.js';
afterEach(() => vi.unstubAllGlobals());
it('isolates cancellation and permits retry after a failed image request', async () => {
  const first = new AbortController(); const second = new AbortController();
  const response = () => ({ ok: true, headers: new Headers({ 'content-type': 'image/png' }), arrayBuffer: async () => new Uint8Array([1]).buffer });
  const fetch = vi.fn((_url: string, options: { signal?: AbortSignal }) => options.signal === first.signal
    ? new Promise<ReturnType<typeof response>>((_resolve, reject) => options.signal!.addEventListener('abort', () => reject(options.signal!.reason), { once: true }))
    : Promise.resolve(response()));
  vi.stubGlobal('fetch', fetch);
  const resolve = createWorkflowImageFetcher(window); const url = 'https://example.test/logo.png';
  const a = resolve(url, first.signal); const b = resolve(url, second.signal);
  const reason = new Error('cancel first'); first.abort(reason);
  await expect(a).rejects.toBe(reason); await expect(b).resolves.toBe('data:image/png;base64,AQ==');
  await expect(resolve(url, first.signal)).rejects.toBe(reason);
  await expect(resolve(url)).resolves.toBe('data:image/png;base64,AQ==');
  expect(fetch).toHaveBeenCalledTimes(3);
});
it('retries a transient failure for the same URL and signal', async () => {
  const fetch = vi.fn().mockResolvedValueOnce({ ok: false }).mockResolvedValueOnce({ ok: true, headers: new Headers({ 'content-type': 'image/png' }), arrayBuffer: async () => new Uint8Array([2]).buffer });
  vi.stubGlobal('fetch', fetch); const resolve = createWorkflowImageFetcher(window); const url = 'https://example.test/logo.png';
  await expect(resolve(url)).rejects.toThrow(/image/i); await expect(resolve(url)).resolves.toBe('data:image/png;base64,Ag=='); expect(fetch).toHaveBeenCalledTimes(2);
});
it('embeds and deduplicates CORS-readable image bytes', async () => {
  const fetch = vi.fn(async () => ({ ok: true, headers: new Headers({ 'content-type': 'image/png' }), arrayBuffer: async () => new Uint8Array([1, 2, 3]).buffer })); vi.stubGlobal('fetch', fetch);
  const resolve = createWorkflowImageFetcher(window); const url = 'https://example.test/logo.png';
  expect(await Promise.all([resolve(url), resolve(url)])).toEqual(['data:image/png;base64,AQID', 'data:image/png;base64,AQID']); expect(fetch).toHaveBeenCalledTimes(1);
});
it('reports inaccessible and non-image responses and preserves abort reason', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, headers: new Headers({ 'content-type': 'text/html' }) })));
  await expect(createWorkflowImageFetcher(window)('https://example.test/logo')).rejects.toThrow(/image/i);
  const controller = new AbortController(); const reason = new Error('cancel image'); controller.abort(reason);
  await expect(createWorkflowImageFetcher(window)('https://example.test/logo', controller.signal)).rejects.toBe(reason);
});

it('fetches in the supplied iframe realm and never falls back to the parent', async () => {
  const frame = document.createElement('iframe'); document.body.append(frame); const child = frame.contentWindow!;
  const parentFetch = vi.fn(); vi.stubGlobal('fetch', parentFetch);
  const childFetch = vi.fn(function(this: Window) { expect(this).toBe(child); return Promise.resolve({ ok: true, headers: new Headers({ 'content-type': 'image/png' }), arrayBuffer: async () => new Uint8Array([4, 5]).buffer }); });
  Object.defineProperty(child, 'fetch', { configurable: true, value: childFetch });
  try {
    const resolve = createWorkflowImageFetcher(child); expect(await Promise.all([resolve('https://example.test/a.png'), resolve('https://example.test/a.png')])).toEqual(['data:image/png;base64,BAU=', 'data:image/png;base64,BAU=']);
    expect(childFetch).toHaveBeenCalledOnce(); expect(parentFetch).not.toHaveBeenCalled();
    Object.defineProperty(child, 'fetch', { configurable: true, value: undefined });
    await expect(createWorkflowImageFetcher(child)('https://example.test/b.png')).rejects.toThrow(/image/i); expect(parentFetch).not.toHaveBeenCalled();
  } finally { frame.remove(); }
});

it('propagates abort from a pending iframe image fetch without retrying in the parent', async () => {
  const frame = document.createElement('iframe'); document.body.append(frame); const child = frame.contentWindow!; const parentFetch = vi.fn(); vi.stubGlobal('fetch', parentFetch);
  Object.defineProperty(child, 'fetch', { configurable: true, value: (_url: string, options: { signal: AbortSignal }) => new Promise((_resolve, reject) => options.signal.addEventListener('abort', () => reject(options.signal.reason), { once: true })) });
  try { const controller = new AbortController(); const reason = new Error('stop child image'); const pending = createWorkflowImageFetcher(child)('https://example.test/image.png', controller.signal); controller.abort(reason); await expect(pending).rejects.toBe(reason); expect(parentFetch).not.toHaveBeenCalled(); }
  finally { frame.remove(); }
});
