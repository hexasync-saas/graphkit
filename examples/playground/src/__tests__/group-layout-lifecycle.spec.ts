import { build } from 'esbuild';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { JSDOM } from 'jsdom';
import { expect, it } from 'vitest';
it('keeps the group layout alive after a cached navigation and cleans up on the later real unload', async () => {
  const demo=resolve('examples/playground/demo');
  const bundle=await build({entryPoints:[resolve(demo,'group-layout.ts')],bundle:true,format:'iife',write:false,loader:{'.css':'empty'},alias:{'@beehexa/graphkit/theme.css':resolve('packages/graphkit/styles/theme.css'), '@beehexa/graphkit':resolve('packages/graphkit/src/index.ts')},logLevel:'silent'});
  const dom=new JSDOM(await readFile(resolve(demo,'group-layout.html'),'utf8'),{runScripts:'dangerously',url:'https://example.test/'});
  try { dom.window.eval(bundle.outputFiles[0]!.text);const doc=dom.window.document;const node=doc.querySelector('[data-node-id="retry"]');expect(node).not.toBeNull();
    dom.window.dispatchEvent(new dom.window.PageTransitionEvent('pagehide',{persisted:true}));dom.window.dispatchEvent(new dom.window.PageTransitionEvent('pageshow',{persisted:true}));expect(doc.querySelector('[data-node-id="retry"]') === node).toBe(true);
    const toggle=doc.querySelector<HTMLElement>('[data-group-toggle="retry"]')!;toggle.click();expect(doc.querySelector('#status')!.textContent).toContain('Preparing group layout');
    dom.window.dispatchEvent(new dom.window.PageTransitionEvent('pagehide',{persisted:false}));expect(doc.querySelector('.graphkit-canvas')).toBeNull();const status=doc.querySelector('#status')!.textContent;toggle.click();await Promise.resolve();expect(doc.querySelector('#status')!.textContent).toBe(status);
  } finally {dom.window.close();}
},30000);
