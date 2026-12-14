import { createWorkflowLegend } from '../src/legend.js';
import { createWorkflowTraceControl } from '../src/trace-control.js';
import { createWorkflowMinimap } from '../src/minimap.js';
const host = document.querySelector<HTMLElement>('#host')!;
const hosts = Array.from({length: 3}, () => { const element = document.createElement('div'); host.append(element); return element; });
const legend = createWorkflowLegend(hosts[0]!, {nodes: [], edges: []}, {open: true});
const trace = createWorkflowTraceControl(hosts[1]!, {trace: {id:'a', direction:'out', depth:1, nodeCount:1, total:1}, onChange() {}, onClear() {}});
const minimap = createWorkflowMinimap(hosts[2]!, {nodes: [], viewport:{x:0,y:0,zoom:1}, pane:{width:100,height:100}}, {autoHide:false, onViewportChange() {}});
Object.assign(window, { fixture: {
  read() { return hosts.map(h => getComputedStyle(h.firstElementChild!).boxShadow); },
  theme(value: string) { document.documentElement.dataset.theme=value; },
  override() { host.style.setProperty('--graphkit-chrome-shadow', 'rgb(1, 2, 3) 1px 2px 3px'); },
  destroy() { legend.destroy(); trace.destroy(); minimap.destroy(); },
}});
