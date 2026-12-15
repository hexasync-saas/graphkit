import { createWorkflowCanvas } from '../src/canvas.js';
const host=document.querySelector<HTMLElement>('#host')!;
const canvas=createWorkflowCanvas(host,{nodes:[{id:'a',label:'A',position:{x:0,y:0},width:200,height:100,cardLook:{title:'A',logos:[{src:'/missing.png',alt:'Missing component'}]}},{id:'b',label:'B',position:{x:300,y:0},width:100,height:50}],edges:[]},{jumps:false});
(window as any).cardProbe={ready:()=>{const root=host.querySelector('[data-node-id="a"]')!;return root.querySelector<HTMLImageElement>('img')?.hidden===true},run(){const root=host.querySelector('[data-node-id="a"]')!;const before=root.querySelector('img');const beforeFallback=root.querySelector<HTMLElement>('[data-logo-fallback]')?.hidden;canvas.graphState.updateNode('b',{label:'Changed'});return {sameImage:before===root.querySelector('img'),beforeFallback,afterFallback:root.querySelector<HTMLElement>('[data-logo-fallback]')?.hidden};},destroy:()=>canvas.destroy()};

const longToken = 'ConnecteurInternational'.repeat(3);
const longFieldsHost = document.createElement('div');
longFieldsHost.style.cssText = 'width:600px;height:600px';
document.body.append(longFieldsHost);
const longFieldsCanvas = createWorkflowCanvas(longFieldsHost, { nodes: [{
  id: 'long-fields', position: { x: 0, y: 0 }, width: 220,
  cardLook: {
    title: 'Synchroniser',
    icon: '◆',
    execution: { state: 'unfinished', label: longToken },
    logos: [{ src: '/missing.png', alt: longToken }],
    indicators: [{ label: longToken, icon: '↻' }],
  },
}], edges: [] }, { jumps: false });
const longFieldsNode = longFieldsHost.querySelector<HTMLElement>('[data-node-id=long-fields]')!;

const readLines = (selector: string) => {
  const field = longFieldsNode.querySelector<HTMLElement>(selector)!;
  const range = document.createRange();
  range.selectNodeContents(field);
  const node = longFieldsNode.getBoundingClientRect();
  const lines = [...range.getClientRects()];
  return {
    text: field.textContent,
    wraps: new Set(lines.map(line => line.top)).size > 1,
    fits: lines.length > 0 && lines.every(line =>
      line.width > 0 && line.left >= node.left && line.right <= node.right),
  };
};

Object.assign(window, { longFieldsProbe: {
  ready: () => longFieldsNode.querySelector<HTMLImageElement>('img')?.hidden === true,
  read() {
    longFieldsCanvas.setViewport({ x: 0, y: 0, zoom: 1 });
    const full = {
      execution: readLines('[data-card-rows] [data-card-field=execution]'),
      indicator: readLines('[data-card-field=indicator]'),
      logo: readLines('[data-logo-fallback]'),
    };
    const fullTitle = readLines('[data-card-rows] [data-card-field=title]');
    const fullHeight = longFieldsNode.offsetHeight;
    longFieldsCanvas.setViewport({ x: 0, y: 0, zoom: 0.5 });
    return {
      full,
      overview: readLines('[data-card-overview] [data-card-field=execution]'),
      fullTitle,
      overviewTitle: readLines('[data-card-overview] [data-card-field=title]'),
      fullHeight,
      overviewHeight: longFieldsNode.offsetHeight,
    };
  },
  destroy: () => longFieldsCanvas.destroy(),
} });
