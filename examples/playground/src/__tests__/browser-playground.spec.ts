import { build, type OutputFile } from 'esbuild';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { JSDOM } from 'jsdom';
import { Script } from 'node:vm';
import { beforeAll, expect, it } from 'vitest';

// The unmodified demo bundle is identical for every test that does not stub the canvas, so it is built once and shared.
let sharedDemoBundle: Promise<{ outputFiles: OutputFile[] }> | undefined;
const demoBundle = () => (sharedDemoBundle ??= build({
  entryPoints: [resolve(process.cwd(), 'examples/playground/demo', 'main.ts')],
  bundle: true, format: 'iife', write: false, outdir: resolve(process.cwd(), 'examples/playground/demo'), logLevel: 'silent',
}));
beforeAll(async () => { await demoBundle(); });
// Compiling the multi-megabyte demo bundle dominated each mount (about 1.3 s solo, 2.3 s under load, measured 2026-12-08).
// A script compiled once runs in each fresh JSDOM window, so every case still starts from a new document and state.
const compiledScripts = new Map<string, Script>();
const runScript = (dom: JSDOM, source: string) => {
  let script = compiledScripts.get(source);
  if (!script) compiledScripts.set(source, script = new Script(source));
  script.runInContext(dom.getInternalVMContext());
};

it('keeps the canvas on a back-forward cache restore and cleans up on a real unload', async () => {
  const demo = resolve(process.cwd(), 'examples/playground/demo');
  const result = await demoBundle();
  const javascript = result.outputFiles.find((file) => file.path.endsWith('.js'));
  expect(javascript).toBeDefined();
  const dom = new JSDOM(await readFile(resolve(demo, 'index.html'), 'utf8'), { runScripts: 'dangerously' });
  try {
    runScript(dom, javascript!.text);
    expect(dom.window.document.querySelectorAll('[data-node-id]')).toHaveLength(3);
    const firstNode = dom.window.document.querySelector('[data-node-id="fetch"]');
    dom.window.dispatchEvent(new dom.window.PageTransitionEvent('pagehide', { persisted: true }));
    dom.window.dispatchEvent(new dom.window.PageTransitionEvent('pageshow', { persisted: true }));
    expect(dom.window.document.querySelectorAll('[data-node-id]')).toHaveLength(3);
    expect(dom.window.document.querySelector('[data-node-id="fetch"]')).toBe(firstNode);
    dom.window.dispatchEvent(new dom.window.PageTransitionEvent('pagehide', { persisted: false }));
    expect(dom.window.document.querySelectorAll('[data-node-id]')).toHaveLength(0);
  } finally {
    dom.window.close();
  }
});

// Split so each case mounts the demo once and performs a few canvas actions: every action re-renders the full canvas in JSDOM.
it('saves and resets a moved node through the playground controls', async () => {
  const demo = resolve(process.cwd(), 'examples/playground/demo');
  const result = await demoBundle();
  const script = result.outputFiles.find((file) => file.path.endsWith('.js'))!;
  const dom = new JSDOM(await readFile(resolve(demo, 'index.html'), 'utf8'), { runScripts: 'dangerously', url: 'https://playground.test/' });
  const flush = () => new Promise((done) => setTimeout(done, 0));
  try {
    runScript(dom, script.text);
    const document = dom.window.document;
    const node = document.querySelector<HTMLElement>('[data-node-id="fetch"]')!;
    node.dispatchEvent(new dom.window.MouseEvent('pointerdown', { button: 0, bubbles: true }));
    node.dispatchEvent(new dom.window.MouseEvent('pointermove', { clientX: 30, bubbles: true }));
    node.dispatchEvent(new dom.window.MouseEvent('pointerup', { clientX: 30, bubbles: true }));
    expect(node.style.left).toBe('110px');
    document.querySelector<HTMLButtonElement>('#save')!.click(); await flush();
    expect(document.querySelector('#status')?.textContent).toBe('View saved.');
    document.querySelector<HTMLButtonElement>('#reset')!.click(); await flush();
    expect(document.querySelector<HTMLElement>('[data-node-id="fetch"]')!.style.left).toBe('80px');
    expect(document.querySelector('#status')?.textContent).toContain('view could not be fitted');
  } finally { dom.window.close(); }
});

it('restores a saved moved node through the playground controls', async () => {
  const demo = resolve(process.cwd(), 'examples/playground/demo');
  const result = await demoBundle();
  const script = result.outputFiles.find((file) => file.path.endsWith('.js'))!;
  const dom = new JSDOM(await readFile(resolve(demo, 'index.html'), 'utf8'), { runScripts: 'dangerously', url: 'https://playground.test/' });
  const flush = () => new Promise((done) => setTimeout(done, 0));
  try {
    runScript(dom, script.text);
    const document = dom.window.document;
    const current = document.querySelector<HTMLElement>('[data-node-id="fetch"]')!;
    current.dispatchEvent(new dom.window.MouseEvent('pointerdown', { button: 0, bubbles: true }));
    current.dispatchEvent(new dom.window.MouseEvent('pointermove', { clientX: 30, bubbles: true }));
    current.dispatchEvent(new dom.window.MouseEvent('pointerup', { clientX: 30, bubbles: true }));
    document.querySelector<HTMLButtonElement>('#save')!.click(); await flush();
    current.dispatchEvent(new dom.window.MouseEvent('pointerdown', { button: 0, bubbles: true }));
    current.dispatchEvent(new dom.window.MouseEvent('pointermove', { clientX: 50, bubbles: true }));
    current.dispatchEvent(new dom.window.MouseEvent('pointerup', { clientX: 50, bubbles: true }));
    document.querySelector<HTMLButtonElement>('#restore')!.click(); await flush();
    expect(document.querySelector<HTMLElement>('[data-node-id="fetch"]')!.style.left).toBe('110px');
    expect(document.querySelector('#status')?.textContent).toBe('View restored. Undo restores positions only, not the viewport.');
  } finally { dom.window.close(); }
});

it('reports a download failure after PNG generation and enables export again', async () => {
  const demo = resolve(process.cwd(), 'examples/playground/demo');
  const result = await build({
    entryPoints: [resolve(demo, 'main.ts')], bundle: true, format: 'iife', write: false, outdir: demo, logLevel: 'silent',
    plugins: [{ name: 'stub-canvas', setup(builder) {
      builder.onResolve({ filter: /^@beehexa\/graphkit$/ }, () => ({ path: 'canvas', namespace: 'test' }));
      builder.onLoad({ filter: /.*/, namespace: 'test' }, () => ({ loader: 'js', contents: `
        export function createWorkflowCanvas() { return {
          getSnapshot: () => ({nodes: [], edges: []}), getViewport: () => ({x: 0, y: 0, zoom: 1}), search: () => [], on: () => () => {},
          exportPng: async () => new Blob(['png'], {type: 'image/png'}), destroy: () => {}
        }; }
        export function planInsertNodeOnEdge() { return {}; }
        export function applyPathEdit() { return "committed"; }
        export function createWorkflowGroup(nodes) { return nodes; }
        export function reparentWorkflowNodes(nodes) { return nodes; }
        export function planWorkflowUngroup(graph) { return { before: graph, after: graph }; }
        export function resolveWorkflowHierarchy() { return { rects: new Map() }; }
        export function equivalentSelection() { return true; }
        export function createWorkflowHistory() { return { begin(){}, commit(){return false}, cancel(){}, clear(){}, getStatus(){return {recording:false}}, undo(){return 'empty'}, redo(){return 'empty'}, dispose(){} }; }
        export function serializeWorkflowGraph(graph, viewport) { return JSON.stringify({graph, viewport}); }
        export function deserializeWorkflowGraph(value) { return JSON.parse(value); }
        export function createWorkflowPersistence() { return {}; }
      ` }));
    } }],
  });
  const dom = new JSDOM(await readFile(resolve(demo, 'index.html'), 'utf8'), { runScripts: 'dangerously', url: 'https://playground.test/' });
  try {
    dom.window.URL.createObjectURL = () => { throw new Error('download unavailable'); };
    runScript(dom, result.outputFiles.find((file) => file.path.endsWith('.js'))!.text);
    const button = dom.window.document.querySelector<HTMLButtonElement>('#export')!;
    button.click();
    await new Promise((done) => setTimeout(done, 0));
    expect(dom.window.document.querySelector('#status')?.textContent).toContain('download unavailable');
    expect(button.disabled).toBe(false);
  } finally { dom.window.close(); }
});

it('keeps export disabled until a pending export finishes and the canvas is mounted', async () => {
  const demo = resolve(process.cwd(), 'examples/playground/demo');
  const result = await build({
    entryPoints: [resolve(demo, 'main.ts')], bundle: true, format: 'iife', write: false, outdir: demo, logLevel: 'silent',
    plugins: [{ name: 'pending-export', setup(builder) {
      builder.onResolve({ filter: /^@beehexa\/graphkit$/ }, () => ({ path: 'canvas', namespace: 'test' }));
      builder.onLoad({ filter: /.*/, namespace: 'test' }, () => ({ loader: 'js', contents: `
        export function createWorkflowCanvas() { return {
          getSnapshot: () => ({nodes: [], edges: []}), getViewport: () => ({x: 0, y: 0, zoom: 1}),
          setViewport: () => {}, search: () => [], previewNode: () => {}, on: () => () => {}, destroy: () => {},
          exportPng: () => new Promise(resolve => { window.finishExport = () => resolve(new Blob(['png'], {type: 'image/png'})); })
        }; }
        export function planInsertNodeOnEdge() { return {}; }
        export function applyPathEdit() { return "committed"; }
        export function createWorkflowGroup(nodes) { return nodes; }
        export function reparentWorkflowNodes(nodes) { return nodes; }
        export function planWorkflowUngroup(graph) { return { before: graph, after: graph }; }
        export function resolveWorkflowHierarchy() { return { rects: new Map() }; }
        export function equivalentSelection() { return true; }
        export function createWorkflowHistory() { return { begin(){}, commit(){return false}, cancel(){}, clear(){}, getStatus(){return {recording:false}}, undo(){return 'empty'}, redo(){return 'empty'}, dispose(){} }; }
        export function serializeWorkflowGraph(graph, viewport) { return JSON.stringify({graph, viewport}); }
        export function deserializeWorkflowGraph(value) { return JSON.parse(value); }
        export function createWorkflowPersistence() { return {}; }
      ` }));
    } }],
  });
  const dom = new JSDOM(await readFile(resolve(demo, 'index.html'), 'utf8'), { runScripts: 'dangerously', url: 'https://playground.test/' });
  try {
    dom.window.URL.createObjectURL = () => 'blob:test';
    dom.window.URL.revokeObjectURL = () => {};
    dom.window.HTMLAnchorElement.prototype.click = () => {};
    runScript(dom, result.outputFiles.find((file) => file.path.endsWith('.js'))!.text);
    const button = dom.window.document.querySelector<HTMLButtonElement>('#export')!;
    const mount = dom.window.document.querySelector<HTMLButtonElement>('#mount')!;
    button.click();
    mount.click();
    mount.click();
    expect(button.disabled).toBe(true);
    mount.click();
    (dom.window as unknown as { finishExport: () => void }).finishExport();
    await new Promise((done) => setTimeout(done, 0));
    expect(button.disabled).toBe(true);
    mount.click();
    expect(button.disabled).toBe(false);
  } finally { dom.window.close(); }
});

it('keeps hidden search results visible and explains when they cannot be navigated or traced', async () => {
  const demo = resolve(process.cwd(), 'examples/playground/demo');
  const result = await build({
    entryPoints: [resolve(demo, 'main.ts')], bundle: true, format: 'iife', write: false, outdir: demo, logLevel: 'silent',
    plugins: [{ name: 'hidden-node', setup(builder) {
      builder.onResolve({ filter: /^@beehexa\/graphkit$/ }, () => ({ path: 'canvas', namespace: 'test' }));
      builder.onLoad({ filter: /.*/, namespace: 'test' }, () => ({ loader: 'js', contents: `
        const node = {id: 'hidden', label: 'Hidden step', hidden: true, position: {x: 0, y: 0}};
        export function createWorkflowCanvas() { return {
          getSnapshot: () => ({nodes: [node], edges: []}), getViewport: () => ({x: 0, y: 0, zoom: 1}),
          search: () => [node], previewNode: id => id === null, focusNode: () => false,
          trace: () => null, on: () => () => {}, destroy: () => {}
        }; }
        export function planInsertNodeOnEdge() { return {}; }
        export function applyPathEdit() { return "committed"; }
        export function createWorkflowGroup(nodes) { return nodes; }
        export function reparentWorkflowNodes(nodes) { return nodes; }
        export function planWorkflowUngroup(graph) { return { before: graph, after: graph }; }
        export function resolveWorkflowHierarchy() { return { rects: new Map() }; }
        export function equivalentSelection() { return true; }
        export function createWorkflowHistory() { return { begin(){}, commit(){return false}, cancel(){}, clear(){}, getStatus(){return {recording:false}}, undo(){return 'empty'}, redo(){return 'empty'}, dispose(){} }; }
        export function serializeWorkflowGraph(graph, viewport) { return JSON.stringify({graph, viewport}); }
        export function deserializeWorkflowGraph(value) { return JSON.parse(value); }
        export function createWorkflowPersistence() { return {}; }
      ` }));
    } }],
  });
  const dom = new JSDOM(await readFile(resolve(demo, 'index.html'), 'utf8'), { runScripts: 'dangerously', url: 'https://playground.test/' });
  try {
    runScript(dom, result.outputFiles.find((file) => file.path.endsWith('.js'))!.text);
    const document = dom.window.document;
    const option = document.querySelector<HTMLElement>('#find-results [role="option"]')!;
    expect(option.textContent).toBe('Hidden step (hidden)');
    option.click();
    expect(document.querySelector('#status')?.textContent).toContain('Hidden step is hidden or unavailable');
    document.querySelector<HTMLButtonElement>('#trace')!.click();
    expect(document.querySelector('#status')?.textContent).toContain('Hidden step is hidden or unavailable');
    document.querySelector<HTMLInputElement>('#find')!.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    expect(document.querySelector('#status')?.textContent).toContain('Hidden step is hidden or unavailable');
  } finally { dom.window.close(); }
});

it('reports storage failures and preserves the current view when reset fails', async () => {
  const demo = resolve(process.cwd(), 'examples/playground/demo');
  const result = await demoBundle();
  const script = result.outputFiles.find((file) => file.path.endsWith('.js'))!;
  const dom = new JSDOM(await readFile(resolve(demo, 'index.html'), 'utf8'), { runScripts: 'dangerously', url: 'https://playground.test/' });
  const flush = () => new Promise((done) => setTimeout(done, 0));
  try {
    runScript(dom, script.text);
    const document = dom.window.document;
    const node = document.querySelector<HTMLElement>('[data-node-id="fetch"]')!;
    node.dispatchEvent(new dom.window.MouseEvent('pointerdown', { button: 0, bubbles: true }));
    node.dispatchEvent(new dom.window.MouseEvent('pointermove', { clientX: 30, bubbles: true }));
    node.dispatchEvent(new dom.window.MouseEvent('pointerup', { clientX: 30, bubbles: true }));
    dom.window.Storage.prototype.removeItem = () => { throw new Error('storage unavailable'); };
    document.querySelector<HTMLButtonElement>('#reset')!.click(); await flush();
    expect(document.querySelector('#status')?.textContent).toContain('storage unavailable');
    expect(document.querySelector<HTMLElement>('[data-node-id="fetch"]')!.style.left).toBe('110px');
    dom.window.Storage.prototype.setItem = () => { throw new Error('storage full'); };
    document.querySelector<HTMLButtonElement>('#save')!.click(); await flush();
    expect(document.querySelector('#status')?.textContent).toContain('storage full');
  } finally { dom.window.close(); }
});

it('navigates every matching label in both directions and traces from the current result', async () => {
  const demo = resolve(process.cwd(), 'examples/playground/demo');
  const result = await demoBundle();
  const script = result.outputFiles.find((file) => file.path.endsWith('.js'))!;
  const dom = new JSDOM(await readFile(resolve(demo, 'index.html'), 'utf8'), { runScripts: 'dangerously', url: 'https://playground.test/' });
  try {
    runScript(dom, script.text);
    const document = dom.window.document;
    const find = document.querySelector<HTMLInputElement>('#find')!;
    find.value = 'order';
    find.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
    expect(document.querySelector('#matches')?.textContent).toBe('0 / 2');
    document.querySelector<HTMLButtonElement>('#next')!.click();
    expect(document.activeElement?.getAttribute('data-node-id')).toBe('fetch');
    document.querySelector<HTMLButtonElement>('#next')!.click();
    expect(document.activeElement?.getAttribute('data-node-id')).toBe('transform');
    document.querySelector<HTMLButtonElement>('#previous')!.click();
    expect(document.activeElement?.getAttribute('data-node-id')).toBe('fetch');
    document.querySelector<HTMLSelectElement>('#trace-direction')!.value = 'out';
    document.querySelector<HTMLButtonElement>('#trace')!.click();
    expect(document.querySelector('[data-edge-id="fetch-transform"]')?.getAttribute('data-traced')).toBe('true');
    document.querySelector<HTMLButtonElement>('#clear-trace')!.click();
    expect(document.querySelector('[data-edge-id="fetch-transform"]')?.hasAttribute('data-traced')).toBe(false);
  } finally { dom.window.close(); }
});

it('previews keyboard search results without selecting or moving the viewport', async () => {
  const demo = resolve(process.cwd(), 'examples/playground/demo');
  const result = await demoBundle();
  const script = result.outputFiles.find((file) => file.path.endsWith('.js'))!;
  const dom = new JSDOM(await readFile(resolve(demo, 'index.html'), 'utf8'), { runScripts: 'dangerously', url: 'https://playground.test/' });
  try {
    runScript(dom, script.text);
    const document = dom.window.document;
    const find = document.querySelector<HTMLInputElement>('#find')!;
    const node = document.querySelector<HTMLElement>('[data-node-id="fetch"]')!;
    const scene = document.querySelector<HTMLElement>('[data-workflow-scene]')!;
    const transform = scene.style.transform;
    find.value = 'order';
    find.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
    expect(document.querySelectorAll('#find-results [role="option"]')).toHaveLength(2);
    find.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    expect(node.dataset.previewed).toBe('true');
    expect(node.getAttribute('aria-selected')).toBe('false');
    expect(scene.style.transform).toBe(transform);
    expect(find.getAttribute('aria-activedescendant')).toBe('find-result-0');
    find.value = 'nothing';
    find.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
    expect(node.dataset.previewed).toBeUndefined();
    expect(document.querySelector('#matches')?.textContent).toBe('No matching nodes');
  } finally { dom.window.close(); }
});

it('traces a clicked result and keeps updated graph through unmount and remount', async () => {
  const demo = resolve(process.cwd(), 'examples/playground/demo');
  const result = await demoBundle();
  const dom = new JSDOM(await readFile(resolve(demo, 'index.html'), 'utf8'), { runScripts: 'dangerously', url: 'https://playground.test/' });
  try {
    runScript(dom, result.outputFiles.find((file) => file.path.endsWith('.js'))!.text);
    const document = dom.window.document;
    const find = document.querySelector<HTMLInputElement>('#find')!;
    find.value = 'order';
    find.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
    (document.querySelectorAll<HTMLElement>('#find-results [role="option"]')[1]!).click();
    document.querySelector<HTMLSelectElement>('#trace-direction')!.value = 'out';
    document.querySelector<HTMLSelectElement>('#trace-depth')!.value = '1';
    document.querySelector<HTMLButtonElement>('#trace')!.click();
    expect(document.querySelector('#status')?.textContent).toBe('Tracing Transform order.');
    expect(document.querySelector('[data-edge-id="transform-save"]')?.getAttribute('data-traced')).toBe('true');
    find.value = 'save';
    find.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
    document.querySelector<HTMLButtonElement>('#trace')!.click();
    expect(document.querySelector('[data-edge-id="save-transform"]')?.getAttribute('data-traced')).toBe('true');
    document.querySelector<HTMLButtonElement>('#update-graph')!.click();
    expect(document.querySelector('[data-node-id="review"]')).not.toBeNull();
    const mount = document.querySelector<HTMLButtonElement>('#mount')!;
    mount.click();
    expect(document.querySelectorAll('[data-node-id]')).toHaveLength(0);
    expect(document.querySelector<HTMLInputElement>('#find')!.disabled).toBe(true);
    mount.click();
    expect(document.querySelector('[data-node-id="review"]')).not.toBeNull();
    expect(document.querySelector<HTMLInputElement>('#find')!.disabled).toBe(false);
    document.querySelector<HTMLButtonElement>('#update-graph')!.click();
    expect(document.querySelector('[data-node-id="review"]')).toBeNull();
  } finally { dom.window.close(); }
});

it('announces connection outcomes and reattaches the listener after remount', async () => {
  const demo = resolve(process.cwd(), 'examples/playground/demo');
  const result = await build({ entryPoints: [resolve(demo, 'main.ts')], bundle: true, format: 'iife', write: false, outdir: demo, logLevel: 'silent', plugins: [{ name: 'connection-events', setup(builder) {
    builder.onResolve({ filter: /^@beehexa\/graphkit$/ }, () => ({ path: 'canvas', namespace: 'test' }));
    builder.onLoad({ filter: /.*/, namespace: 'test' }, () => ({ loader: 'js', contents: `
      export function createWorkflowCanvas() {
        let connection;
        globalThis.emitConnection = (event) => connection?.(event);
        return { getSnapshot: () => ({ nodes: [], edges: [] }), getViewport: () => ({ x: 0, y: 0, zoom: 1 }), setViewport() {}, search: () => [], previewNode() {},
          on(type, listener) { if (type === 'connection') { connection = listener; return () => { connection = undefined; }; } return () => {}; }, destroy() {} };
      }
      export function planInsertNodeOnEdge() { return {}; }
        export function applyPathEdit() { return "committed"; }
        export function createWorkflowGroup(nodes) { return nodes; }
        export function reparentWorkflowNodes(nodes) { return nodes; }
        export function planWorkflowUngroup(graph) { return { before: graph, after: graph }; }
        export function resolveWorkflowHierarchy() { return { rects: new Map() }; }
        export function equivalentSelection() { return true; }
        export function createWorkflowHistory() { return { begin(){}, commit(){return false}, cancel(){}, clear(){}, getStatus(){return {recording:false}}, undo(){return 'empty'}, redo(){return 'empty'}, dispose(){} }; }
        export function serializeWorkflowGraph(graph, viewport) { return JSON.stringify({graph, viewport}); }
        export function deserializeWorkflowGraph(value) { return JSON.parse(value); }
        export function createWorkflowPersistence() { return {}; }
    ` }));
  } }] });
  const dom = new JSDOM(await readFile(resolve(demo, 'index.html'), 'utf8'), { runScripts: 'dangerously', url: 'https://playground.test/' });
  try {
    runScript(dom, result.outputFiles.find((file) => file.path.endsWith('.js'))!.text);
    const emit = (dom.window as unknown as { emitConnection: (event: unknown) => void }).emitConnection;
    const status = dom.window.document.querySelector('#connection-status')!;
    emit({ type: 'clickConnectStart', state: {} });
    expect(status.textContent).toContain('Select a compatible handle');
    emit({ type: 'connect', outcome: 'committed', state: { connection: { source: 'fetch', target: 'save' } } });
    expect(status.textContent).toContain('fetch → save saved');
    emit({ type: 'clickConnectEnd', outcome: 'invalid', state: {} });
    expect(status.textContent).toContain('No connection was saved');
    emit({ type: 'connectEnd', outcome: 'cancelled', state: {} });
    expect(status.textContent).toBe('Connection cancelled.');
    dom.window.document.querySelector<HTMLButtonElement>('#mount')!.click();
    dom.window.document.querySelector<HTMLButtonElement>('#mount')!.click();
    (dom.window as unknown as { emitConnection: (event: unknown) => void }).emitConnection({ type: 'reconnect', outcome: 'proposed', state: { connection: { source: 'save', target: 'fetch' } } });
    expect(status.textContent).toContain('Reconnection save → fetch proposed');
  } finally { dom.window.close(); }
});

it('shows the selected steps from graph state and restores the status after remount', async () => {
  const demo = resolve(process.cwd(), 'examples/playground/demo');
  const result = await demoBundle();
  const dom = new JSDOM(await readFile(resolve(demo, 'index.html'), 'utf8'), { runScripts: 'dangerously', url: 'https://playground.test/' });
  try {
    runScript(dom, result.outputFiles.find((file) => file.path.endsWith('.js'))!.text);
    const document = dom.window.document;
    expect(document.querySelector('#selection-status')?.textContent).toBe('No steps selected.');
    document.querySelector<HTMLElement>('[data-node-id="fetch"]')!.click();
    expect(document.querySelector('#selection-status')?.textContent).toBe('Selected: Fetch orders.');
    document.querySelector<HTMLButtonElement>('#mount')!.click();
    expect(document.querySelector('#selection-status')?.textContent).toBe('Canvas unmounted.');
    document.querySelector<HTMLButtonElement>('#mount')!.click();
    expect(document.querySelector('#selection-status')?.textContent).toBe('Selected: Fetch orders.');
  } finally { dom.window.close(); }
});

it('saves, restores and resets the full graph and reports host storage errors', async () => {
  const demo = resolve(process.cwd(), 'examples/playground/demo');
  const result = await demoBundle();
  const dom = new JSDOM(await readFile(resolve(demo, 'index.html'), 'utf8'), { runScripts: 'dangerously', url: 'https://playground.test/' });
  const flush = () => new Promise((done) => setTimeout(done, 0));
  try {
    runScript(dom, result.outputFiles.find((file) => file.path.endsWith('.js'))!.text);
    const document = dom.window.document;
    const click = (selector: string) => document.querySelector<HTMLButtonElement>(selector)!.click();
    click('#update-graph');
    click('#save-graph'); await flush();
    expect(document.querySelector('#status')?.textContent).toBe('Graph saved.');
    click('#update-graph');
    expect(document.querySelector('[data-node-id="review"]')).toBeNull();
    click('#restore-graph'); await flush();
    expect(document.querySelector('[data-node-id="review"]')).not.toBeNull();
    expect(document.querySelector('#status')?.textContent).toBe('Graph restored.');
    click('#reset-graph'); await flush();
    expect(document.querySelector('[data-node-id="review"]')).toBeNull();
    expect(document.querySelector('#status')?.textContent).toBe('Graph reset.');
    dom.window.localStorage.setItem('graphkit-playground-graph', '{bad');
    click('#restore-graph'); await flush();
    expect(document.querySelector('#status')?.textContent).toMatch(/Could not update view: Invalid workflow document JSON/);
    expect(document.querySelectorAll('[data-node-id]')).toHaveLength(3);
  } finally { dom.window.close(); }
});

// Split so each case mounts the demo once and performs a few canvas actions: every action re-renders the full canvas in JSDOM.
it('groups selected steps and restores collapsed group data from host storage', async () => {
  const demo = resolve(process.cwd(), 'examples/playground/demo');
  const result = await demoBundle();
  const dom = new JSDOM(await readFile(resolve(demo, 'index.html'), 'utf8'), { runScripts: 'dangerously', url: 'https://playground.test/' });
  const flush = () => new Promise((done) => setTimeout(done, 0));
  try {
    runScript(dom, result.outputFiles.find((file) => file.path.endsWith('.js'))!.text);
    const doc = dom.window.document;
    const click = (selector: string) => doc.querySelector<HTMLElement>(selector)!.click();
    click('[data-node-id="fetch"]');
    doc.querySelector('[data-node-id="transform"]')!.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true, ctrlKey: true }));
    click('#create-group');
    expect(doc.querySelector('#group-status')?.textContent).toBe('Created Group 1.');
    expect(Boolean(doc.querySelector('[data-node-id="group-1"]'))).toBe(true);
    click('[data-group-toggle="group-1"]');
    expect(Boolean(doc.querySelector('[data-node-id="fetch"]'))).toBe(false);
    click('#save-graph'); await flush();
    click('#ungroup');
    expect(Boolean(doc.querySelector('[data-node-id="group-1"]'))).toBe(false);
    click('#restore-graph'); await flush();
    expect(Boolean(doc.querySelector('[data-node-id="group-1"]'))).toBe(true);
    expect(Boolean(doc.querySelector('[data-node-id="fetch"]'))).toBe(false);
  } finally { dom.window.close(); }
});

it('expands a collapsed group and ungroups its steps', async () => {
  const demo = resolve(process.cwd(), 'examples/playground/demo');
  const result = await demoBundle();
  const dom = new JSDOM(await readFile(resolve(demo, 'index.html'), 'utf8'), { runScripts: 'dangerously', url: 'https://playground.test/' });
  try {
    runScript(dom, result.outputFiles.find((file) => file.path.endsWith('.js'))!.text);
    const doc = dom.window.document;
    const click = (selector: string) => doc.querySelector<HTMLElement>(selector)!.click();
    click('[data-node-id="fetch"]');
    doc.querySelector('[data-node-id="transform"]')!.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true, ctrlKey: true }));
    click('#create-group');
    expect(doc.querySelector('#group-status')?.textContent).toBe('Created Group 1.');
    expect(Boolean(doc.querySelector('[data-node-id="group-1"]'))).toBe(true);
    click('[data-group-toggle="group-1"]');
    expect(Boolean(doc.querySelector('[data-node-id="fetch"]'))).toBe(false);
    click('[data-group-toggle="group-1"]');
    expect(Boolean(doc.querySelector('[data-node-id="fetch"]'))).toBe(true);
    doc.querySelector<HTMLSelectElement>('#target-group')!.value = 'group-1';
    click('#ungroup');
    expect(Boolean(doc.querySelector('[data-node-id="group-1"]'))).toBe(false);
    expect(Boolean(doc.querySelector('[data-node-id="fetch"]'))).toBe(true);
  } finally { dom.window.close(); }
});


it('adds control points in segment order and leaves them intact when the route is unavailable', async () => {
  const demo = resolve(process.cwd(), 'examples/playground/demo');
  const result = await demoBundle();
  const dom = new JSDOM(await readFile(resolve(demo, 'index.html'), 'utf8'), { runScripts: 'dangerously', url: 'https://playground.test/' });
  try {
    runScript(dom, result.outputFiles.find(file => file.path.endsWith('.js'))!.text);
    const doc = dom.window.document;
    const edgeId = doc.querySelector<HTMLSelectElement>('#edit-edge')!.value;
    doc.querySelector<HTMLButtonElement>('#add-control-point')!.click();
    expect(doc.querySelector('#path-status')?.textContent).toBe('Control point added.');
    doc.querySelector<HTMLButtonElement>('#add-control-point')!.click();
    expect(doc.querySelector('#path-status')?.textContent).toBe('Control point added.');
    doc.querySelector<HTMLButtonElement>('#save-graph')!.click(); await new Promise(done => setTimeout(done, 0));
    const before = JSON.parse(dom.window.localStorage.getItem('graphkit-playground-graph')!);
    const points = before.graph.edges.find((edge: { id: string }) => edge.id === edgeId).controlPoints;
    expect(points).toEqual([{ x: 265, y: 124 }, { x: 330, y: 124 }]);
    doc.querySelector<HTMLButtonElement>('#insert-step')!.click();
    expect(doc.querySelector('#path-status')?.textContent).toContain('Connection route is unavailable');
    doc.querySelector<HTMLButtonElement>('#save-graph')!.click();
    await new Promise(done => setTimeout(done, 0));
    const saved = JSON.parse(dom.window.localStorage.getItem('graphkit-playground-graph')!);
    const split = saved.graph.edges.filter((edge: { id: string }) => edge.id === edgeId || edge.id === 'inserted-edge-1');
    expect(split).toHaveLength(1);
    expect(split.flatMap((edge: { controlPoints?: unknown[] }) => edge.controlPoints ?? [])).toHaveLength(2);
  } finally { dom.window.close(); }
});


it('switches light, dark and system tokens while retaining the live graph', async () => {
  const demo = resolve(process.cwd(), 'examples/playground/demo');
  const result = await demoBundle();
  const script = result.outputFiles.find(file => file.path.endsWith('.js'))!;
  const dom = new JSDOM(await readFile(resolve(demo, 'index.html'), 'utf8'), { runScripts: 'dangerously', url: 'https://playground.test/' });
  try {
    runScript(dom, script.text);
    const document = dom.window.document; const root = document.documentElement;
    const theme = document.querySelector<HTMLSelectElement>('#theme')!;
    expect(document.querySelector('label[for="theme"]')?.textContent).toBe('Theme');
    expect([...theme.options].map(option => option.value)).toEqual(['light', 'dark', 'system']);
    const node = document.querySelector<HTMLElement>('[data-node-id="fetch"]')!;
    node.dispatchEvent(new dom.window.MouseEvent('pointerdown', { button: 0, bubbles: true }));
    node.dispatchEvent(new dom.window.MouseEvent('pointermove', { clientX: 30, bubbles: true }));
    node.dispatchEvent(new dom.window.MouseEvent('pointerup', { clientX: 30, bubbles: true }));
    const position = node.style.left;
    for (const [value, attribute] of [['dark', 'dark'], ['system', null], ['light', 'light']] as const) {
      theme.value = value; theme.dispatchEvent(new dom.window.Event('change', { bubbles: true }));
      expect(root.getAttribute('data-theme')).toBe(attribute);
      expect(document.querySelector('[data-node-id="fetch"]')).toBe(node); expect(node.style.left).toBe(position);
    }
  } finally { dom.window.close(); }
});

// One case per alignment: each needs a freshly mounted demo, and six mounts in one case exceeded the test budget.
it.each(['left', 'center-x', 'right', 'top', 'center-y', 'bottom'])('offers the keyboard-accessible %s alignment and preserves the command focus', async (mode) => {
  const demo = resolve(process.cwd(), 'examples/playground/demo');
  const result = await demoBundle();
  const script = result.outputFiles.find(file => file.path.endsWith('.js'))!;
  {
    const dom = new JSDOM(await readFile(resolve(demo, 'index.html'), 'utf8'), { runScripts: 'dangerously', url: 'https://playground.test/' });
    try {
      runScript(dom, script.text); const document = dom.window.document;
      const align = document.querySelector<HTMLSelectElement>('#align-mode')!;
      expect(document.querySelector('label[for="align-mode"]')?.textContent).toBe('Alignment');
      expect([...align.options].map(option => option.value)).toEqual(['left', 'center-x', 'right', 'top', 'center-y', 'bottom']);
      const first = document.querySelector<HTMLElement>('[data-node-id="fetch"]')!;
      const second = document.querySelector<HTMLElement>('[data-node-id="transform"]')!;
      first.dispatchEvent(new dom.window.MouseEvent('pointerdown', { button: 0, bubbles: true }));
      first.dispatchEvent(new dom.window.MouseEvent('pointermove', { clientY: 35, bubbles: true }));
      first.dispatchEvent(new dom.window.MouseEvent('pointerup', { clientY: 35, bubbles: true }));
      first.click(); second.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true, ctrlKey: true }));
      align.value = mode; align.dispatchEvent(new dom.window.Event('change', { bubbles: true }));
      const button = document.querySelector<HTMLButtonElement>('#align-left')!; button.focus(); button.click();
      expect(document.activeElement).toBe(button);
      expect(document.querySelector('#selection-status')?.textContent).toBe(`Selected steps aligned: ${align.selectedOptions[0]!.textContent!.toLowerCase()}.`);
      if (['left', 'center-x', 'right'].includes(mode)) expect(first.style.left).toBe(second.style.left);
      else expect(first.style.top).toBe(second.style.top);
    } finally { dom.window.close(); }
  }
});

// Split from one case: the remount half mounts the demo twice more, which pushed the combined case past the default budget under load.
it('undoes and redoes grouping', async () => {
  const demo=resolve(process.cwd(),'examples/playground/demo');
  const result=await demoBundle();
  const dom=new JSDOM(await readFile(resolve(demo,'index.html'),'utf8'),{runScripts:'dangerously',url:'https://playground.test/'});
  try {
    runScript(dom, result.outputFiles.find(file=>file.path.endsWith('.js'))!.text);const doc=dom.window.document;
    const click=(selector:string)=>doc.querySelector<HTMLElement>(selector)!.click();
    click('[data-node-id="fetch"]');doc.querySelector('[data-node-id="transform"]')!.dispatchEvent(new dom.window.MouseEvent('click',{bubbles:true,ctrlKey:true}));
    click('#create-group');expect(doc.querySelector('[data-node-id="group-1"]')).not.toBeNull();
    click('#undo-group');expect(doc.querySelector('[data-node-id="group-1"]')).toBeNull();expect(doc.querySelector<HTMLSelectElement>('#target-group')!.value).toBe('');
    click('#redo-group');expect(doc.querySelector('[data-node-id="group-1"]')).not.toBeNull();
  } finally {dom.window.close();}
});

// Split so each case mounts the demo once and performs a few canvas actions: every action re-renders the full canvas in JSDOM.
it('undoes group visibility and ungrouping', async () => {
  const demo=resolve(process.cwd(),'examples/playground/demo');
  const result=await demoBundle();
  const dom=new JSDOM(await readFile(resolve(demo,'index.html'),'utf8'),{runScripts:'dangerously',url:'https://playground.test/'});
  try {
    runScript(dom, result.outputFiles.find(file=>file.path.endsWith('.js'))!.text);const doc=dom.window.document;
    const click=(selector:string)=>doc.querySelector<HTMLElement>(selector)!.click();
    click('[data-node-id="fetch"]');doc.querySelector('[data-node-id="transform"]')!.dispatchEvent(new dom.window.MouseEvent('click',{bubbles:true,ctrlKey:true}));
    click('#create-group');expect(doc.querySelector('[data-node-id="group-1"]')).not.toBeNull();
    click('[data-group-toggle="group-1"]');expect(doc.querySelector('[data-node-id="fetch"]')).toBeNull();click('#undo-group');expect(doc.querySelector('[data-node-id="fetch"]')).not.toBeNull();
    doc.querySelector<HTMLSelectElement>('#target-group')!.value='group-1';click('#ungroup');expect(doc.querySelector('[data-node-id="group-1"]')).toBeNull();click('#undo-group');expect(doc.querySelector('[data-node-id="group-1"]')).not.toBeNull();
  } finally {dom.window.close();}
});

it('resets group history on remount', async () => {
  const demo=resolve(process.cwd(),'examples/playground/demo');
  const result=await demoBundle();
  const dom=new JSDOM(await readFile(resolve(demo,'index.html'),'utf8'),{runScripts:'dangerously',url:'https://playground.test/'});
  try {
    runScript(dom, result.outputFiles.find(file=>file.path.endsWith('.js'))!.text);const doc=dom.window.document;
    const click=(selector:string)=>doc.querySelector<HTMLElement>(selector)!.click();
    click('[data-node-id="fetch"]');doc.querySelector('[data-node-id="transform"]')!.dispatchEvent(new dom.window.MouseEvent('click',{bubbles:true,ctrlKey:true}));
    click('#create-group');expect(doc.querySelector('[data-node-id="group-1"]')).not.toBeNull();
    click('#mount');click('#mount');click('#undo-group');expect(doc.querySelector('#group-status')?.textContent).toContain('empty');
  } finally {dom.window.close();}
});

// Split so each case mounts the demo once and performs a few canvas actions: every action re-renders the full canvas in JSDOM.
it('undoes reparenting', async () => {
  const demo=resolve(process.cwd(),'examples/playground/demo');const result=await demoBundle();
  const dom=new JSDOM(await readFile(resolve(demo,'index.html'),'utf8'),{runScripts:'dangerously',url:'https://playground.test/'});const flush=()=>new Promise(done=>setTimeout(done,0));
  try {runScript(dom, result.outputFiles.find(file=>file.path.endsWith('.js'))!.text);const doc=dom.window.document;const click=(s:string)=>doc.querySelector<HTMLElement>(s)!.click();
    click('[data-node-id="fetch"]');click('#create-group');click('[data-node-id="save"]');doc.querySelector<HTMLSelectElement>('#target-group')!.value='group-1';click('#reparent');
    click('#save-graph');await flush();let saved=JSON.parse(dom.window.localStorage.getItem('graphkit-playground-graph')!);expect(saved.graph.nodes.find((n:{id:string})=>n.id==='save').parentId).toBe('group-1');
    click('#undo-group');click('#save-graph');await flush();saved=JSON.parse(dom.window.localStorage.getItem('graphkit-playground-graph')!);expect(saved.graph.nodes.find((n:{id:string})=>n.id==='save').parentId).toBeUndefined();
  } finally {dom.window.close();}
});

it('clears group history after reset', async () => {
  const demo=resolve(process.cwd(),'examples/playground/demo');const result=await demoBundle();
  const dom=new JSDOM(await readFile(resolve(demo,'index.html'),'utf8'),{runScripts:'dangerously',url:'https://playground.test/'});const flush=()=>new Promise(done=>setTimeout(done,0));
  try {runScript(dom, result.outputFiles.find(file=>file.path.endsWith('.js'))!.text);const doc=dom.window.document;const click=(s:string)=>doc.querySelector<HTMLElement>(s)!.click();
    click('[data-node-id="fetch"]');click('#create-group');click('[data-node-id="save"]');doc.querySelector<HTMLSelectElement>('#target-group')!.value='group-1';click('#reparent');
    click('#save-graph');await flush();let saved=JSON.parse(dom.window.localStorage.getItem('graphkit-playground-graph')!);expect(saved.graph.nodes.find((n:{id:string})=>n.id==='save').parentId).toBe('group-1');
    click('#undo-group');
    click('#redo-group');click('#reset-graph');await flush();click('#undo-group');expect(doc.querySelector('#group-status')?.textContent).toContain('empty');expect(doc.querySelector('[data-node-id="group-1"]')).toBeNull();
  } finally {dom.window.close();}
});
