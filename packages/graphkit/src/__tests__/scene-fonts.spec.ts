// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { embedWorkflowFontFaces, snapshotWorkflowFontFaces } from '../scene-fonts.js';

afterEach(() => vi.unstubAllGlobals());
const face = { declarations: [['font-family', 'Demo', ''], ['src', 'url("./demo.woff2") format("woff2")', '']] as Array<[string, string, string]>, source: 'url("./demo.woff2") format("woff2")', base: 'https://example.test/css/' };

it('embeds loaded font resources once while retaining face descriptors', async () => {
  const fetch = vi.fn(async (_url: string) => ({ ok: true, arrayBuffer: async () => new Uint8Array([1, 2, 3]).buffer })); vi.stubGlobal('fetch', fetch);
  const result = await embedWorkflowFontFaces(document, { faces: [face, face], uncertain: false });
  expect(fetch).toHaveBeenCalledTimes(1); expect(fetch.mock.calls[0]![0]).toBe('https://example.test/css/demo.woff2');
  expect(result.css).toContain('data:application/octet-stream;base64,AQID'); expect(result.css).toContain('format("woff2")'); expect(result.fallback).toBeNull();
});

it('reports a failed font resource as fallback and propagates cancellation', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false })));
  expect(await embedWorkflowFontFaces(document, { faces: [face], uncertain: false })).toEqual({ css: '', fallback: true });
  const controller = new AbortController(); const reason = new Error('cancelled'); controller.abort(reason);
  await expect(embedWorkflowFontFaces(document, { faces: [face], uncertain: false }, controller.signal)).rejects.toBe(reason);
});

it('leaves font verification unknown when a stylesheet is unreadable or a runtime face has no rule', async () => {
  const inaccessible = { disabled: false, media: { length: 0 }, get cssRules(): never { throw new Error('cross-origin'); } };
  const fake = { defaultView: window, fonts: { forEach(callback: (value: { family: string; status: string }) => void) { callback({ family: 'Runtime', status: 'loaded' }); } }, styleSheets: [inaccessible], adoptedStyleSheets: [], baseURI: 'https://example.test/' } as unknown as Document;
  for (const scenario of [
    fake,
    { ...fake, fonts: { forEach() {} } } as unknown as Document,
    { ...fake, styleSheets: [] } as unknown as Document,
  ]) {
    const snapshot = snapshotWorkflowFontFaces(scenario);
    expect(snapshot.uncertain).toBe(true); expect(snapshot.faces).toEqual([]);
    expect((await embedWorkflowFontFaces(document, snapshot)).fallback).toBeNull();
  }
});

it('propagates an abort while a font download is pending', async () => {
  vi.stubGlobal('fetch', vi.fn((_url: string, options: { signal: AbortSignal }) => new Promise((_resolve, reject) => options.signal.addEventListener('abort', () => reject(options.signal.reason), { once: true }))));
  const controller = new AbortController(); const reason = new Error('stop font download');
  const pending = embedWorkflowFontFaces(document, { faces: [face], uncertain: false }, controller.signal);
  await Promise.resolve(); controller.abort(reason);
  await expect(pending).rejects.toBe(reason);
});

it('selects only loaded font weight and Unicode subset descriptors', () => {
  const rule = (source: string, weight: string, range: string) => {
    const values: Record<string, string> = { 'font-family': 'Demo', src: source, 'font-weight': weight, 'unicode-range': range };
    return { type: 5, style: { *[Symbol.iterator]() { yield* Object.keys(values); }, getPropertyValue(name: string) { return values[name] ?? ''; }, getPropertyPriority() { return ''; } } };
  };
  const loaded = { family: 'Demo', status: 'loaded', weight: '400', style: 'normal', stretch: 'normal', unicodeRange: 'U+1E00-1EFF' };
  const fake = { defaultView: window, fonts: { forEach(callback: (item: typeof loaded) => void) { callback(loaded); } }, styleSheets: [{ disabled: false, media: { length: 0 }, cssRules: [rule('url(/regular.woff2)', '400', 'U+1E00-1EFF'), rule('url(/bold.woff2)', '700', 'U+1E00-1EFF'), rule('url(/latin.woff2)', '400', 'U+0000-007F')] }], adoptedStyleSheets: [], baseURI: 'https://example.test/' } as unknown as Document;
  const result = snapshotWorkflowFontFaces(fake);
  expect(result.faces.map(item => item.source)).toEqual(['url(/regular.woff2)']); expect(result.uncertain).toBe(false);
});

it('does not claim a fallback when identical descriptors make the loaded source ambiguous', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false })));
  const result = await embedWorkflowFontFaces(document, { faces: [{ ...face, ambiguous: true }], uncertain: true });
  expect(result.css).toBe(''); expect(result.fallback).toBeNull();
});

it('fetches font bytes using the scene document realm, never the parent', async () => {
  const frame = document.createElement('iframe'); document.body.append(frame); const child = frame.contentWindow!;
  const parentFetch = vi.fn(); vi.stubGlobal('fetch', parentFetch);
  const childFetch = vi.fn(function(this: Window) { expect(this).toBe(child); return Promise.resolve({ ok: true, arrayBuffer: async () => new Uint8Array([4, 5]).buffer }); });
  Object.defineProperty(child, 'fetch', { configurable: true, value: childFetch });
  try {
    const result = await embedWorkflowFontFaces(frame.contentDocument!, { faces: [face, face], uncertain: false });
    expect(result.css).toContain('data:application/octet-stream;base64,BAU='); expect(childFetch).toHaveBeenCalledOnce(); expect(parentFetch).not.toHaveBeenCalled();
    Object.defineProperty(child, 'fetch', { configurable: true, value: undefined });
    expect((await embedWorkflowFontFaces(frame.contentDocument!, { faces: [face], uncertain: false })).fallback).toBe(true); expect(parentFetch).not.toHaveBeenCalled();
  } finally { frame.remove(); }
});

it('propagates abort from a pending iframe font fetch without retrying in the parent', async () => {
  const frame = document.createElement('iframe'); document.body.append(frame); const child = frame.contentWindow!; const parentFetch = vi.fn(); vi.stubGlobal('fetch', parentFetch);
  Object.defineProperty(child, 'fetch', { configurable: true, value: (_url: string, options: { signal: AbortSignal }) => new Promise((_resolve, reject) => options.signal.addEventListener('abort', () => reject(options.signal.reason), { once: true })) });
  try { const controller = new AbortController(); const reason = new Error('stop child font'); const pending = embedWorkflowFontFaces(frame.contentDocument!, { faces: [face], uncertain: false }, controller.signal); await Promise.resolve(); controller.abort(reason); await expect(pending).rejects.toBe(reason); expect(parentFetch).not.toHaveBeenCalled(); }
  finally { frame.remove(); }
});

it('retains individual available sources in CSS order and preserves format, tech and local candidates', async () => {
  const fetch = vi.fn(async (url: string) => ({ ok: !url.includes('missing'), arrayBuffer: async () => new Uint8Array([1, 2, 3]).buffer })); vi.stubGlobal('fetch', fetch);
  const source = 'local("A, B"), url("first.woff2") format("woff2") tech(variations), url("missing.woff") format("woff"), url("last.woff2") format("woff2")';
  const candidate = { ...face, source, declarations: [['font-family', 'Demo', ''], ['src', source, '']] as Array<[string, string, string]> };
  const result = await embedWorkflowFontFaces(document, { faces: [candidate], uncertain: false });
  expect(result.fallback).toBeNull(); expect(result.css).toContain('local("A, B")'); expect(result.css).toContain('format("woff2") tech(variations)'); expect(result.css).not.toContain('missing.woff');
  expect(result.css.indexOf('local("A, B")')).toBeLessThan(result.css.indexOf('data:application/octet-stream')); expect((result.css.match(/data:application\/octet-stream/g) ?? [])).toHaveLength(2);
});

it('keeps later sources after the first fails and leaves local-only availability unknown', async () => {
  const fetch = vi.fn(async (url: string) => ({ ok: !url.includes('missing'), arrayBuffer: async () => new Uint8Array([1]).buffer })); vi.stubGlobal('fetch', fetch);
  const source = 'url("missing.woff2") format("woff2"), local("Demo, Local"), url("good.woff") format("woff")';
  const candidate = { ...face, source, declarations: [['src', source, '']] as Array<[string, string, string]> };
  const result = await embedWorkflowFontFaces(document, { faces: [candidate], uncertain: false });
  expect(result.css).toContain('local("Demo, Local"), url("data:application/octet-stream;base64,AQ==") format("woff")'); expect(result.fallback).toBeNull();
  const allFailed = { ...candidate, source: 'url("missing.woff2"), url("missing.woff")' };
  expect(await embedWorkflowFontFaces(document, { faces: [allFailed], uncertain: false })).toEqual({ css: '', fallback: true });
});

it('preserves unsupported format hints, escaped source separators and data URL commas for browser selection', async () => {
  const fetch = vi.fn(async () => ({ ok: true, arrayBuffer: async () => new Uint8Array([1]).buffer })); vi.stubGlobal('fetch', fetch);
  const source = 'url("data:font/woff2;base64,AQ==") format("woff2"), local("Name\\, Variant"), url("good.woff") format("unknown-format") tech(variations)';
  const candidate = { ...face, source, declarations: [['src', source, '']] as Array<[string, string, string]> };
  const result = await embedWorkflowFontFaces(document, { faces: [candidate], uncertain: false });
  expect(result.css).toContain('url("data:font/woff2;base64,AQ==") format("woff2"), local("Name\\, Variant")'); expect(result.css).toContain('format("unknown-format") tech(variations)'); expect(result.fallback).toBeNull(); expect(fetch).toHaveBeenCalledOnce();
});

it('propagates abort while another source in the same face has already succeeded', async () => {
  const fetch = vi.fn((url: string, options: { signal: AbortSignal }) => url.endsWith('slow.woff2') ? new Promise((_resolve, reject) => options.signal.addEventListener('abort', () => reject(options.signal.reason), { once: true })) : Promise.resolve({ ok: true, arrayBuffer: async () => new Uint8Array([1]).buffer })); vi.stubGlobal('fetch', fetch);
  const source = 'url("good.woff2"), url("slow.woff2")'; const candidate = { ...face, source, declarations: [['src', source, '']] as Array<[string, string, string]> };
  const controller = new AbortController(); const reason = new Error('abort remaining source'); const pending = embedWorkflowFontFaces(document, { faces: [candidate], uncertain: false }, controller.signal);
  await Promise.resolve(); await Promise.resolve(); controller.abort(reason); await expect(pending).rejects.toBe(reason);
});
