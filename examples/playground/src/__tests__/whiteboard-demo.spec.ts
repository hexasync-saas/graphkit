import { build, type OutputFile } from 'esbuild';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { JSDOM } from 'jsdom';
import { Script } from 'node:vm';
import { beforeAll, expect, it } from 'vitest';
import type { WhiteboardGeometryWorkerJob } from '@beehexa/graphkit';

let workerBundle: Promise<string> | undefined;
const geometryWorkerBundle = () => (workerBundle ??= build({ entryPoints: [resolve(process.cwd(),'packages/graphkit/src/whiteboard-geometry-worker.ts')], bundle: true, format: 'iife', platform: 'browser', write: false, logLevel: 'silent' }).then(result => result.outputFiles[0]!.text));
async function installGeometryWorker(dom: JSDOM) {
  const source = await geometryWorkerBundle();
  class GeometryWorker extends dom.window.EventTarget {
    private stopped = false;
    private receive: ((event: {data: WhiteboardGeometryWorkerJob}) => void) | undefined;
    constructor() {
      super();
      const scope = {
        addEventListener: (_type: string, listener: (event: {data: WhiteboardGeometryWorkerJob}) => void) => { this.receive = listener; },
        postMessage: (data: unknown) => { if (!this.stopped) this.dispatchEvent(new dom.window.MessageEvent('message',{data})); },
      };
      new Function('globalThis', source)(scope);
    }
    postMessage(job: WhiteboardGeometryWorkerJob) {
      queueMicrotask(() => {
        if (this.stopped) return;
        try { this.receive!({data:job}); } catch { this.dispatchEvent(new dom.window.Event('error')); }
      });
    }
    terminate() { this.stopped = true; }
  }
  Object.defineProperty(dom.window,'Worker',{value:GeometryWorker,configurable:true});
}

// Every case mounts the same whiteboard demo, so its bundle of the vanilla source is built once and shared.
let sharedWhiteboardBundle: Promise<{ outputFiles: OutputFile[] }> | undefined;
const whiteboardBundle = () => {
  const repo = process.cwd(); const demo = resolve(repo, 'examples/playground/demo');
  return (sharedWhiteboardBundle ??= build({ entryPoints: [resolve(demo, 'whiteboard.ts')], bundle: true, format: 'iife', write: false, outdir: demo, logLevel: 'silent', define: { 'import.meta.url': '"https://playground.test/dist/whiteboard.js"' }, alias: { '@beehexa/graphkit/theme.css': resolve(repo, 'packages/graphkit/styles/theme.css'), '@beehexa/graphkit': resolve(repo, 'packages/graphkit/src/index.ts') } }));
};
beforeAll(async () => { await Promise.all([whiteboardBundle(), geometryWorkerBundle()]); });
// The demo bundle is compiled once and run in each fresh JSDOM window (about 0.6 s to 0.37 s per mount, measured 2026-12-08).
const compiledScripts = new Map<string, Script>();
const runScript = (dom: JSDOM, source: string) => {
  let script = compiledScripts.get(source);
  if (!script) compiledScripts.set(source, script = new Script(source));
  script.runInContext(dom.getInternalVMContext());
};

function waitForStatus(dom: JSDOM): Promise<void> {
  const status = dom.window.document.querySelector('#status')!;
  const ready = () => /(?:freehand|lasso|erase|rectangle): (?:committed|cancelled|proposed|partial)\.|Could not complete action:/.test(status.textContent ?? '');
  if (ready()) return Promise.resolve();
  return new Promise((resolve,reject) => {
    const timer = setTimeout(() => { observer.disconnect(); reject(new Error(`Whiteboard action did not finish: ${status.textContent}`)); },5000);
    const observer = new dom.window.MutationObserver(() => { if (ready()) { clearTimeout(timer); observer.disconnect(); resolve(); } });
    observer.observe(status,{childList:true,characterData:true,subtree:true});
  });
}

// Split from one long scenario: each case mounts the demo once and stays within the default test budget.
it('offers keyboard drawing with undo and redo of shapes and edge styles', async () => {
  const repo = process.cwd(); const demo = resolve(repo, 'examples/playground/demo');
  const result = await whiteboardBundle();
  const dom = new JSDOM(await readFile(resolve(demo, 'whiteboard.html'), 'utf8'), { runScripts: 'dangerously', url: 'https://playground.test/' });
  const flush = () => new Promise(done => setTimeout(done, 0));
  try {
    await installGeometryWorker(dom);
    runScript(dom, result.outputFiles.find(file => file.path.endsWith('.js'))!.text);
    const doc = dom.window.document; const tool = doc.querySelector<HTMLSelectElement>('#tool')!;
    const select = (value: string) => { tool.value = value; tool.dispatchEvent(new dom.window.Event('change', { bubbles: true })); };
    const click = (id: string) => doc.querySelector<HTMLButtonElement>(`#${id}`)!.click();
    select('rectangle'); click('apply-coordinates'); await flush();
    expect(doc.querySelectorAll('[data-whiteboard-shape="rectangle"]')).toHaveLength(1);
    click('undo'); expect(doc.querySelectorAll('[data-whiteboard-shape="rectangle"]')).toHaveLength(0);
    click('redo'); expect(doc.querySelectorAll('[data-whiteboard-shape="rectangle"]')).toHaveLength(1);
    const dashed=doc.querySelector<HTMLInputElement>('#edge-dashed')!;dashed.checked=true;dashed.dispatchEvent(new dom.window.Event('change',{bubbles:true}));
    click('undo');expect(dashed.checked).toBe(false);expect(doc.querySelectorAll('[data-whiteboard-shape="rectangle"]')).toHaveLength(1);
    click('undo');expect(doc.querySelectorAll('[data-whiteboard-shape="rectangle"]')).toHaveLength(0);
    click('redo');click('redo');expect(dashed.checked).toBe(true);expect(doc.querySelectorAll('[data-whiteboard-shape="rectangle"]')).toHaveLength(1);
    const edgeType=doc.querySelector<HTMLSelectElement>('#edge-type')!;edgeType.value='bezier';edgeType.dispatchEvent(new dom.window.Event('change',{bubbles:true}));
    click('undo');expect(edgeType.value).toBe('straight');click('redo');expect(edgeType.value).toBe('bezier');
  } finally { dom.window.close(); }
});

it('applies host rejection and restores the saved graph after keyboard drawing', async () => {
  const repo = process.cwd(); const demo = resolve(repo, 'examples/playground/demo');
  const result = await whiteboardBundle();
  const dom = new JSDOM(await readFile(resolve(demo, 'whiteboard.html'), 'utf8'), { runScripts: 'dangerously', url: 'https://playground.test/' });
  const flush = () => new Promise(done => setTimeout(done, 0));
  try {
    await installGeometryWorker(dom);
    runScript(dom, result.outputFiles.find(file => file.path.endsWith('.js'))!.text);
    const doc = dom.window.document; const tool = doc.querySelector<HTMLSelectElement>('#tool')!; const decision = doc.querySelector<HTMLSelectElement>('#decision')!;
    const select = (value: string) => { tool.value = value; tool.dispatchEvent(new dom.window.Event('change', { bubbles: true })); };
    const click = (id: string) => doc.querySelector<HTMLButtonElement>(`#${id}`)!.click();
    select('rectangle'); click('apply-coordinates'); await flush();
    expect(doc.querySelectorAll('[data-whiteboard-shape="rectangle"]')).toHaveLength(1);
    click('save'); await flush(); expect(doc.querySelector('#status')?.textContent).toBe('Graph saved.');
    decision.value = 'reject'; select('freehand'); click('apply-coordinates'); await flush();
    expect(doc.querySelectorAll('[data-whiteboard-shape="freehand"]')).toHaveLength(0);
    expect(doc.querySelector('#status')?.textContent).toBe('freehand: cancelled.');
    decision.value = 'accept'; click('apply-coordinates'); await flush();
    expect(doc.querySelectorAll('[data-whiteboard-shape="freehand"]')).toHaveLength(1);
    click('restore'); await flush();
    expect(doc.querySelectorAll('[data-whiteboard-shape="rectangle"]')).toHaveLength(1);
    expect(doc.querySelectorAll('[data-whiteboard-shape="freehand"]')).toHaveLength(0);
  } finally { dom.window.close(); }
});

it('uses arbitrary keyboard paths for drawing, lasso and erasing, and rejects invalid paths', async () => {
  const repo = process.cwd(); const demo = resolve(repo, 'examples/playground/demo');
  const result = await whiteboardBundle();
  const dom = new JSDOM(await readFile(resolve(demo, 'whiteboard.html'), 'utf8'), { runScripts: 'dangerously', url: 'https://playground.test/' });
  try {
    dom.window.HTMLElement.prototype.getBoundingClientRect = () => ({ x: 0, y: 0, left: 0, top: 0, right: 1000, bottom: 1000, width: 1000, height: 1000, toJSON() {} });
    await installGeometryWorker(dom);
    runScript(dom, result.outputFiles.find(file => file.path.endsWith('.js'))!.text);
    const doc = dom.window.document; const tool = doc.querySelector<HTMLSelectElement>('#tool')!; const path = doc.querySelector<HTMLTextAreaElement>('#path-points')!;
    const select = (value: string) => { tool.value = value; tool.dispatchEvent(new dom.window.Event('change', { bubbles: true })); };
    const apply = async (value: string) => { path.value = value; doc.querySelector('#status')!.textContent=''; doc.querySelector<HTMLButtonElement>('#apply-path')!.click(); await waitForStatus(dom); };
    select('freehand'); await apply('300, 100\n360, 150\n420, 100');
    expect(doc.querySelector('[data-whiteboard-shape="freehand"] polyline')?.getAttribute('points')).toBe('0,0 60,50 120,0');
    await apply('1, 2\ninvalid');
    expect(doc.querySelector('#status')?.textContent).toContain('line 2');
    expect(doc.querySelectorAll('[data-whiteboard-shape="freehand"]')).toHaveLength(1);
    select('lasso'); await apply('290, 90\n430, 90\n430, 160\n290, 160');
    expect(doc.querySelector('[data-whiteboard-shape="freehand"]')?.closest('[aria-selected]')?.getAttribute('aria-selected')).toBe('true');
    select('erase'); await apply('300, 200\n360, 150\n420, 200');
    expect(doc.querySelectorAll('[data-whiteboard-shape="freehand"]')).toHaveLength(0);
  } finally { dom.window.close(); }
});

it('selects and erases offscreen annotations by keyboard coordinates', async () => {
  const repo = process.cwd(); const demo = resolve(repo, 'examples/playground/demo');
  const result = await whiteboardBundle();
  const dom = new JSDOM(await readFile(resolve(demo, 'whiteboard.html'), 'utf8'), {runScripts:'dangerously', url:'https://playground.test/'});
  try {
    dom.window.HTMLElement.prototype.getBoundingClientRect = () => ({x:0,y:0,left:0,top:0,right:100,bottom:100,width:100,height:100,toJSON(){}});
    await installGeometryWorker(dom);
    runScript(dom, result.outputFiles.find(file => file.path.endsWith('.js'))!.text);
    const doc=dom.window.document; const tool=doc.querySelector<HTMLSelectElement>('#tool')!; const path=doc.querySelector<HTMLTextAreaElement>('#path-points')!;
    const select=(value:string)=>{tool.value=value;tool.dispatchEvent(new dom.window.Event('change',{bubbles:true}));};
    const apply=async(value:string)=>{path.value=value;doc.querySelector('#status')!.textContent='';doc.querySelector<HTMLButtonElement>('#apply-path')!.click();await waitForStatus(dom);};
    select('freehand'); await apply('1000, 1000\n1050, 1050');
    select('lasso'); await apply('990, 990\n1060, 990\n1060, 1060\n990, 1060');
    expect(doc.querySelector('[data-whiteboard-shape="freehand"]')?.closest('[aria-selected]')?.getAttribute('aria-selected')).toBe('true');
    select('erase'); await apply('1000, 1000\n1050, 1050'); expect(doc.querySelector('[data-whiteboard-shape="freehand"]')).toBeNull();
  } finally {dom.window.close();}
});

it('confirms the connected workflow node and edge together before erasing, with undo', async () => {
  const repo = process.cwd(); const demo = resolve(repo, 'examples/playground/demo');
  const result = await whiteboardBundle();
  const dom = new JSDOM(await readFile(resolve(demo, 'whiteboard.html'), 'utf8'), { runScripts: 'dangerously', url: 'https://playground.test/' });
  try {
    dom.window.HTMLElement.prototype.getBoundingClientRect = () => ({x:0,y:0,left:0,top:0,right:1000,bottom:1000,width:1000,height:1000,toJSON(){}});
    const confirmations: string[] = []; let accept = false;
    dom.window.confirm = message => { confirmations.push(message ?? ''); return accept; };
    await installGeometryWorker(dom);
    runScript(dom, result.outputFiles.find(file => file.path.endsWith('.js'))!.text);
    const doc = dom.window.document; const tool = doc.querySelector<HTMLSelectElement>('#tool')!; tool.value = 'erase'; tool.dispatchEvent(new dom.window.Event('change', { bubbles: true }));
    const path = doc.querySelector<HTMLTextAreaElement>('#path-points')!; path.value = '60, 90\n80, 90';
    const apply = async () => { doc.querySelector('#status')!.textContent=''; doc.querySelector<HTMLButtonElement>('#apply-path')!.click(); await waitForStatus(dom); };
    await apply(); expect(confirmations.at(-1)).toContain('Node: Example workflow step (first)'); expect(confirmations.at(-1)).toContain('Edge: first-next (first → next)');
    expect(doc.querySelector('[data-edge-hit="first-next"]')).not.toBeNull();
    accept = true; await apply(); expect(doc.querySelector('[data-edge-hit="first-next"]')).toBeNull();
    expect(doc.querySelector<HTMLInputElement>('#edge-dashed')!.disabled).toBe(true);
    doc.querySelector<HTMLButtonElement>('#undo')!.click(); expect(doc.querySelector('[data-edge-hit="first-next"]')).not.toBeNull();
    expect(doc.querySelector<HTMLInputElement>('#edge-dashed')!.disabled).toBe(false);
  } finally { dom.window.close(); }
});

it('reports an unavailable worker and does not erase graph elements', async () => {
  const repo = process.cwd(); const demo = resolve(repo, 'examples/playground/demo');
  const result = await whiteboardBundle();
  const dom = new JSDOM(await readFile(resolve(demo, 'whiteboard.html'), 'utf8'), {runScripts:'dangerously',url:'https://playground.test/'});
  try {
    dom.window.HTMLElement.prototype.getBoundingClientRect = () => ({x:0,y:0,left:0,top:0,right:1000,bottom:1000,width:1000,height:1000,toJSON(){}});
    Object.defineProperty(dom.window,'Worker',{value:undefined,configurable:true});
    runScript(dom, result.outputFiles.find(file => file.path.endsWith('.js'))!.text);
    const doc=dom.window.document;const tool=doc.querySelector<HTMLSelectElement>('#tool')!;tool.value='erase';tool.dispatchEvent(new dom.window.Event('change',{bubbles:true}));
    doc.querySelector<HTMLTextAreaElement>('#path-points')!.value='60, 90\n130, 200';doc.querySelector('#status')!.textContent='';doc.querySelector<HTMLButtonElement>('#apply-path')!.click();await waitForStatus(dom);
    expect(doc.querySelector('#status')?.textContent).toMatch(/Could not complete action:.*Worker/);
    expect(doc.querySelector('[data-node-id="first"]')).not.toBeNull();expect(doc.querySelector('[data-edge-hit="first-next"]')).not.toBeNull();
  } finally { dom.window.close(); }
});
