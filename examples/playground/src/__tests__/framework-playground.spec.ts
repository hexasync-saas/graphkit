import { build } from 'esbuild';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { Script } from 'node:vm';
import { JSDOM } from 'jsdom';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';

const demo = resolve(process.cwd(), 'examples/playground/demo');
const flush = () => new Promise((done) => setTimeout(done, 0));

/** Bundles and compiles the demo once; every test still runs it in a page of its own. `renderers` replaces the framework renderers. */
const bundleDemo = async (renderers?: string): Promise<Script> => {
  const result = await build({ entryPoints: [resolve(demo, 'frameworks.ts')], bundle: true, format: 'iife', define: { __VUE_OPTIONS_API__: 'true', __VUE_PROD_DEVTOOLS__: 'false', __VUE_PROD_HYDRATION_MISMATCH_DETAILS__: 'false' }, write: false, outdir: demo, logLevel: 'silent', plugins: renderers === undefined ? [] : [{ name: 'stub-renderers', setup(builder) {
    builder.onResolve({ filter: /^\.\/framework-renderers$/ }, () => ({ path: 'renderers', namespace: 'test' }));
    builder.onLoad({ filter: /.*/, namespace: 'test' }, () => ({ loader: 'js', contents: renderers }));
  } }] });
  return new Script(result.outputFiles.find((file) => file.path.endsWith('.js'))!.text);
};

const pages: JSDOM[] = [];
afterEach(() => { for (const page of pages.splice(0)) page.window.close(); });

const openPage = async (script: Script) => {
  const dom = new JSDOM(await readFile(resolve(demo, 'frameworks.html'), 'utf8'), { runScripts: 'dangerously', url: 'https://playground.test/' });
  pages.push(dom);
  const observers: { disconnects: number }[] = [];
  Object.defineProperty(dom.window, 'ResizeObserver', { value: class { entry = { disconnects: 0 }; constructor() { observers.push(this.entry); } observe() {} unobserve() {} disconnect() { this.entry.disconnects++; } } });
  script.runInContext(dom.getInternalVMContext());
  await flush();
  const document = dom.window.document;
  return {
    dom, document, observers,
    status: () => document.querySelector('#status')?.textContent,
    cards: () => [...document.querySelectorAll<HTMLElement>('[data-framework-card]')],
    press: async (selector: string) => { document.querySelector<HTMLButtonElement>(selector)!.click(); await flush(); },
  };
};

describe('framework playground', () => {
  let script: Script;
  beforeAll(async () => { script = await bundleDemo(); });

  it('mounts independent JavaScript, Vue and React canvases', async () => {
    const { cards, status } = await openPage(script);
    expect(status()).toBe('All canvases mounted.');
    const mounted = cards();
    expect(mounted.map((card) => card.dataset.frameworkCard)).toEqual(['javascript', 'vue', 'react']);
    for (const card of mounted) expect(card.querySelector('[data-label]')?.textContent).toBe('Review order 0');
    mounted[0]!.querySelector<HTMLButtonElement>('button')!.click();
    await flush();
    expect(mounted[0]!.querySelector('button')?.textContent).toBe('Count: 1');
    expect(mounted[1]!.querySelector('button')?.textContent).toBe('Count: 0');
  });

  it('updates every canvas and keeps its elements and renderer state', async () => {
    const { cards, press, status } = await openPage(script);
    const mounted = cards();
    expect(mounted.length).toBe(3);
    mounted[0]!.querySelector<HTMLButtonElement>('button')!.click();
    await flush();
    await press('#update');
    expect(status()).toBe('All canvases updated.');
    for (const card of mounted) {
      expect(card.isConnected).toBe(true);
      expect(card.querySelector('[data-label]')?.textContent).toBe('Review order 1');
    }
    expect(mounted[0]!.querySelector('button')?.textContent).toBe('Count: 1');
  });

  it('unmounts every canvas and disconnects each observer once', async () => {
    const { cards, observers, press, status } = await openPage(script);
    expect(cards().length).toBe(3);
    await press('#update');
    await press('#unmount');
    expect(cards().length).toBe(0);
    expect(observers.length).toBeGreaterThanOrEqual(3);
    expect(observers.every(observer => observer.disconnects === 1)).toBe(true);
    expect(status()).toBe('All canvases unmounted.');
  });

  it('mounts the canvases again with the updated graph', async () => {
    const { cards, document, press } = await openPage(script);
    await press('#update');
    await press('#unmount');
    expect(cards().length).toBe(0);
    await press('#mount');
    expect(cards().length).toBe(3);
    expect(document.querySelector('[data-label]')?.textContent).toBe('Review order 1');
  });

  it('disconnects each observer once when the page goes away after a remount', async () => {
    const { dom, observers, press } = await openPage(script);
    await press('#unmount');
    const earlier = observers.length;
    await press('#mount');
    const remounted = observers.slice(earlier);
    expect(remounted.length).toBeGreaterThanOrEqual(3);
    expect(remounted.every(observer => observer.disconnects === 0)).toBe(true);
    dom.window.dispatchEvent(new dom.window.PageTransitionEvent('pagehide', { persisted: false }));
    await flush();
    expect(observers.every(observer => observer.disconnects === 1)).toBe(true);
  });
});

describe('framework playground with a renderer whose update fails', () => {
  let script: Script;
  beforeAll(async () => { script = await bundleDemo(`
    const factory = () => (container) => { container.textContent = 'Renderer'; return { update() { throw new Error('renderer update failed'); }, dispose() {} }; };
    export const createVueNodeRenderer = factory;
    export const createReactNodeRenderer = factory;
    const passive = () => () => ({ update() {}, dispose() {} });
    export const createVueEdgeRenderer = passive, createReactEdgeRenderer = passive;
    export const createVueHandleRenderer = passive, createReactHandleRenderer = passive;
  `); });

  it('reports renderer update failures instead of reporting success', async () => {
    const { press, status } = await openPage(script);
    expect(status()).toBe('All canvases mounted.');
    await press('#update');
    expect(status()).toContain('renderer update failed');
    expect(status()).toContain('Could not update canvases');
  });
});

describe('framework playground with a Vue renderer whose disposal fails', () => {
  let script: Script;
  beforeAll(async () => { script = await bundleDemo(`
    export const createVueNodeRenderer = () => () => ({ update() {}, dispose() { throw new Error('Vue dispose failed'); } });
    export const createReactNodeRenderer = () => () => ({ update() {}, dispose() {} });
    const passive = () => () => ({ update() {}, dispose() {} });
    export const createVueEdgeRenderer = passive, createReactEdgeRenderer = passive;
    export const createVueHandleRenderer = passive, createReactHandleRenderer = passive;
  `); });

  it('reports a Vue renderer disposal failure instead of claiming all canvases unmounted', async () => {
    const { document, press, status } = await openPage(script);
    expect(status()).toBe('All canvases mounted.');
    await press('#unmount');
    expect(status()).toContain('Could not unmount canvases');
    expect(status()).toContain('Vue dispose failed');
    expect(document.querySelectorAll('.graphkit-canvas')).toHaveLength(0);
  });
});
