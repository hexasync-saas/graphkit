import {createWorkflowLegend} from '../src/legend.js';
const host=document.querySelector<HTMLElement>('#host')!;
createWorkflowLegend(host,{nodes:[{id:'a'},{id:'b'}],edges:[{id:'e',source:'a',target:'b',label:'yes'}]},{open:true});
Object.assign(window,{fixture:{read(){const row=[...host.querySelectorAll('li')].find(li=>li.textContent?.includes('Branch label'))!;return {label:row.textContent,markup:row.querySelector('svg')!.innerHTML}}}});
