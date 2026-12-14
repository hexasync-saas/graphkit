import { build } from 'esbuild';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { JSDOM } from 'jsdom';
import { expect, it } from 'vitest';

it('runs layout algorithms, respects host decisions and resets positions', async () => {
  const demo = resolve(process.cwd(), 'examples/playground/demo');
  const result = await build({ entryPoints: [resolve(demo, 'layout.ts')], bundle: true, format: 'iife', write: false, outdir: demo, logLevel: 'silent', alias: { '@beehexa/graphkit/theme.css': resolve(process.cwd(), 'packages/graphkit/styles/theme.css'), '@beehexa/graphkit': resolve(process.cwd(), 'packages/graphkit/src/index.ts') } });
  const dom = new JSDOM(await readFile(resolve(demo, 'layout.html'), 'utf8'), { runScripts: 'dangerously', url: 'https://playground.test/' });
  const wait = async () => { for (let i = 0; i < 100 && doc.querySelector('#status')?.textContent === 'Running layout…'; i++) await new Promise(done => setTimeout(done, 5)); };
  const doc = dom.window.document;
  try {
    dom.window.eval(result.outputFiles.find(file => file.path.endsWith('.js'))!.text);
    const select = (id: string, value: string) => { doc.querySelector<HTMLSelectElement>(`#${id}`)!.value = value; };
    const click = (id: string) => doc.querySelector<HTMLButtonElement>(`#${id}`)!.click();
    const positions = () => Array.from(doc.querySelectorAll<HTMLElement>('[data-node-id]'), node => `${node.dataset.nodeId}:${node.style.left},${node.style.top}`);
    const initial = positions();
    select('decision', 'reject'); click('run'); await wait();
    expect(doc.querySelector('#status')?.textContent).toContain('cancelled'); expect(positions()).toEqual(initial);
    select('decision', 'defer'); click('run'); await wait();
    expect(doc.querySelector('#status')?.textContent).toContain('proposed'); expect(positions()).toEqual(initial);
    select('decision', 'accept'); select('algorithm', 'layered'); select('direction', 'right'); click('run'); await wait();
    expect(doc.querySelector('#status')?.textContent).toContain('committed'); expect(positions()).not.toEqual(initial);
    const laidOut = positions(); select('decision', 'reject'); click('reset');
    expect(doc.querySelector('#status')?.textContent).toContain('cancelled'); expect(positions()).toEqual(laidOut);
    select('decision', 'defer'); click('reset'); expect(doc.querySelector('#status')?.textContent).toContain('proposed'); expect(positions()).toEqual(laidOut);
    select('decision', 'accept'); click('reset'); expect(positions()).toEqual(initial);
    select('algorithm', 'tree'); select('direction', 'down'); click('run'); await wait(); expect(doc.querySelector('#status')?.textContent).toContain('committed');
    click('reset'); select('algorithm', 'force'); click('run'); await wait(); expect(doc.querySelector('#status')?.textContent).toContain('committed');
    const algorithm = doc.querySelector<HTMLSelectElement>('#algorithm')!; const invalid = doc.createElement('option'); invalid.value = 'invalid'; algorithm.append(invalid); algorithm.value = 'invalid'; click('run'); await wait();
    expect(doc.querySelector('#status')?.textContent).toContain('Unknown layout adapter');
  } finally { dom.window.close(); }
});

it.each(['unmeasured','fractional'] as const)('rejects a force layout when %s node geometry changes while layout runs', async mode => {
  const demo=resolve(process.cwd(),'examples/playground/demo');
  const bundle=await build({entryPoints:[resolve(demo,'layout.ts')],bundle:true,format:'iife',write:false,outdir:demo,logLevel:'silent',alias:{'@beehexa/graphkit/theme.css':resolve(process.cwd(),'packages/graphkit/styles/theme.css'), '@beehexa/graphkit':resolve(process.cwd(),'packages/graphkit/src/index.ts')}});
  const dom=new JSDOM(await readFile(resolve(demo,'layout.html'),'utf8'),{runScripts:'dangerously',url:'https://playground.test/'});const doc=dom.window.document;
  try {
    dom.window.eval(bundle.outputFiles.find(file=>file.path.endsWith('.js'))!.text);
    let measured=mode==='fractional';const elements=[...doc.querySelectorAll<HTMLElement>('[data-node-id]')];for(const element of elements){if(measured){element.style.width='100.1px';element.style.height='64px'}Object.defineProperties(element,{offsetWidth:{get:()=>measured?100:0},offsetHeight:{get:()=>measured?64:0},getClientRects:{value:()=>measured?[{}]:[]}})}
    const before=[...doc.querySelectorAll<HTMLElement>('[data-node-id]')].map(node=>[node.style.left,node.style.top]);
    doc.querySelector<HTMLSelectElement>('#algorithm')!.value='force';doc.querySelector<HTMLButtonElement>('#run')!.click();queueMicrotask(()=>{measured=true;if(mode==='fractional')elements[0]!.style.width='100.4px'});
    for(let i=0;i<300&&doc.querySelector('#status')!.textContent==='Running layout…';i++)await new Promise(resolve=>setTimeout(resolve,5));
    expect(doc.querySelector('#status')!.textContent).toContain('Node size changed during layout');expect([...doc.querySelectorAll<HTMLElement>('[data-node-id]')].map(node=>[node.style.left,node.style.top])).toEqual(before);
  } finally {dom.window.close()}
});
