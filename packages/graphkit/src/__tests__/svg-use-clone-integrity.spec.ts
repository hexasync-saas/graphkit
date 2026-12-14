// @vitest-environment jsdom
import { expect, it } from 'vitest';
import { snapshotWorkflowSvgUseCloneIntegrity } from '../svg-use-clone-integrity.js';

it('allows exporter-managed image styles in a referenced SVG subtree and detects later mutation', () => {
  const root=document.createElement('div'); const ns='http://www.w3.org/2000/svg'; const svg=document.createElementNS(ns,'svg'); const defs=document.createElementNS(ns,'defs'); const group=document.createElementNS(ns,'g'); group.id='definition'; const foreign=document.createElementNS(ns,'foreignObject'); const content=document.createElement('div'); content.style.maskImage='url("https://example.test/mask.png")'; foreign.append(content); group.append(foreign); defs.append(group); const use=document.createElementNS(ns,'use'); use.setAttribute('href','#definition'); svg.append(defs,use); root.append(svg);
  content.style.borderImageSource='url("https://example.test/border.png")'; content.style.borderImageSlice='1';
  const style=new Map<string,string|undefined>([['mask-image',undefined],['border-image-source',undefined]]); const verify=snapshotWorkflowSvgUseCloneIntegrity(root,{images:new Map(),backgrounds:new Map(),styles:new Map([[content,style]])});
  content.style.maskImage='url("data:image/png;base64,AQ==")'; style.set('mask-image',content.style.maskImage); content.style.borderImageSource='url("data:image/png;base64,Ag==")';style.set('border-image-source',content.style.borderImageSource); expect(verify()).toBe(true);
  content.style.maskImage='url("https://example.test/replaced.png")'; expect(()=>verify()).toThrow(/style resource changed/);
});
