/** Fetch same-origin or CORS-enabled browser image bytes for a self-contained export. */
export function createWorkflowImageFetcher(view: Window) {
  const requests = new Map<string, Map<AbortSignal | undefined, Promise<string>>>();
  return (url: string, signal?: AbortSignal): Promise<string> => {
    if (signal?.aborted) return Promise.reject(signal.reason);
    let bySignal = requests.get(url);
    if (!bySignal) { bySignal = new Map(); requests.set(url, bySignal); }
    let pending = bySignal.get(signal);
    if (!pending) {
      pending = (async () => {
        try {
          signal?.throwIfAborted(); const protocol = new URL(url).protocol;
          if (!['http:', 'https:', 'blob:'].includes(protocol)) throw new Error('Unsupported image URL.');
          if (typeof view.fetch !== 'function') throw new Error('Image fetching is unavailable in the scene window.');
          const response = await view.fetch(url, { signal }); if (!response.ok) throw new Error('Image request failed.');
          const mime = response.headers.get('content-type')?.split(';', 1)[0]?.trim().toLowerCase();
          if (!mime || !/^image\/[a-z0-9.+-]+$/.test(mime)) throw new Error('Image response has an invalid content type.');
          const bytes = new Uint8Array(await response.arrayBuffer()); signal?.throwIfAborted();
          if (!bytes.length) throw new Error('Image response is empty.');
          let binary = ''; for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
          return `data:${mime};base64,${view.btoa(binary)}`;
        } catch (error) {
          signal?.throwIfAborted(); throw new Error('Cannot embed an image in the workflow scene.', { cause: error });
        }
      })();
      const entry = bySignal;
      pending = pending.catch(error => {
        if (entry.get(signal) === pending) { entry.delete(signal); if (!entry.size) requests.delete(url); }
        throw error;
      });
      bySignal.set(signal, pending);
    }
    return pending;
  };
}
