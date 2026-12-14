import { build } from 'esbuild';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { Script } from 'node:vm';
import { JSDOM } from 'jsdom';
import { afterEach, beforeAll, expect, it } from 'vitest';

const demo = resolve(process.cwd(), 'examples/playground/demo');

// The demo is bundled and compiled once; every test runs it in a page of its own.
let script: Script;
beforeAll(async () => {
  const bundle = await build({ entryPoints: [resolve(demo, 'external-state.ts')], bundle: true, format: 'iife', write: false, outdir: demo, logLevel: 'silent', alias: { '@beehexa/graphkit/theme.css': resolve(process.cwd(), 'packages/graphkit/styles/theme.css'), '@beehexa/graphkit': resolve(process.cwd(), 'packages/graphkit/src/index.ts') } });
  script = new Script(bundle.outputFiles.find(file => file.path.endsWith('.js'))!.text);
});

const pages: JSDOM[] = [];
afterEach(() => { for (const page of pages.splice(0)) page.window.close(); });

const openPage = async () => {
  const dom = new JSDOM(await readFile(resolve(demo, 'external-state.html'), 'utf8'), { runScripts: 'dangerously', pretendToBeVisual: true, url: 'https://playground.test/' });
  pages.push(dom);
  script.runInContext(dom.getInternalVMContext());
  const doc = dom.window.document;
  const click = (id: string) => doc.querySelector<HTMLButtonElement>(`#${id}`)!.click();
  return {
    dom, doc, click,
    label: (side: string) => doc.querySelector(`#canvas-${side} [data-node-id="start"]`)!.textContent,
    status: () => doc.querySelector('#status')!.textContent,
    edit: (side: string, value: string) => { doc.querySelector<HTMLInputElement>(`#label-${side}`)!.value = value; click(`apply-${side}`); },
  };
};

it('synchronizes an online edit to both editors without echo', async () => {
  const { edit, label, status } = await openPage();
  edit('a', 'Online edit'); expect(label('a')).toContain('Online edit'); expect(label('b')).toContain('Online edit');
  expect(status()).toBe('Online; 0 queued.');
});

it('queues offline edits and replays them in host order without echo', async () => {
  const { click, doc, edit, label, status } = await openPage();
  click('connection'); edit('a', 'Offline A'); edit('b', 'Offline B');
  expect(label('a')).toContain('Offline A'); expect(label('b')).toContain('Offline B');
  expect(status()).toBe('Offline; 2 queued.');
  click('connection'); expect(label('a')).toContain('Offline B'); expect(label('b')).toContain('Offline B');
  expect(status()).toBe('Online; 0 queued.');
  for (let i = 0; i < 30 && !doc.querySelector('#computed')!.textContent!.includes('Offline B'); i++) await new Promise(resolve => setTimeout(resolve, 5));
  expect(doc.querySelector('#computed')!.textContent).toBe('Editor A end receives: Offline B');
});

it('rejects an empty step label and keeps the shared one', async () => {
  const { edit, label, status } = await openPage();
  edit('b', 'Shared label'); expect(label('a')).toContain('Shared label');
  edit('b', ''); expect(status()).toBe('Enter a step label.'); expect(label('a')).toContain('Shared label');
});

it('removes the canvas when the page goes away', async () => {
  const { dom, doc } = await openPage();
  expect(doc.querySelector('#canvas-a')!.children.length).toBeGreaterThan(0);
  dom.window.dispatchEvent(new dom.window.PageTransitionEvent('pagehide'));
  expect(doc.querySelector('#canvas-a')!.children).toHaveLength(0);
});
