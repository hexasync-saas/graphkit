import { createWorkflowChromeIcon } from './chrome-icons.js';
export type WorkflowTraceDirection = 'in' | 'out' | 'both';
export type WorkflowTraceDepth = number | 'all';
export interface WorkflowTraceControlValue { id: string; direction: WorkflowTraceDirection; depth: WorkflowTraceDepth; nodeCount: number; total: number }
export interface WorkflowTraceControlTexts {
  status: (id: string, count: number, total: number) => string;
  /** Opt into a second formatter call with a marker to identify the ID, as in workflow-canvas. */
  statusIdMode?: 'legacy' | 'vue-flow';
  title: string; direction: string; in: string; out: string; both: string; depth: string; all: string; decrease: string; increase: string; clear: string;
  inTitle?: string; outTitle?: string; bothTitle?: string;
}
export interface WorkflowTraceControlOptions {
  trace: WorkflowTraceControlValue | null;
  onChange(value: { direction: WorkflowTraceDirection; depth: WorkflowTraceDepth }): void | boolean;
  onClear(): void;
  /** Formatted first binding for the clear action; omit when unbound. */
  clearShortcut?: string;
  /** Focus destination if the trace disappears while a control has focus. */
  focusFallback?: () => HTMLElement | null | undefined;
  texts?: Partial<WorkflowTraceControlTexts>;
}
export interface WorkflowTraceControl { update(options: WorkflowTraceControlOptions): void; destroy(): void }
const defaults: Required<WorkflowTraceControlTexts> = { statusIdMode: 'legacy', status: (id, count, total) => `Tracing ${id} · ${count} of ${total} nodes`, title: 'Trace controls', direction: 'Trace direction', in: 'In', out: 'Out', both: 'Both', inTitle: 'Nodes that lead to this one', outTitle: 'Nodes that follow this one', bothTitle: 'In and out', depth: 'Depth', all: 'All', decrease: 'Decrease depth', increase: 'Increase depth', clear: 'Clear' };

const traceStyles = new WeakMap<Node, { style: HTMLStyleElement; users: number }>();
function acquireTraceStyles(host: HTMLElement): () => void {
  const tree = host.getRootNode();
  const parent = tree.nodeType === 9 ? (tree as Document).head : tree.nodeType === 11 ? tree : host;
  let entry = traceStyles.get(parent);
  if (!entry) {
    const style = host.ownerDocument.createElement('style'); style.dataset.workflowTraceStyle = '';
    style.textContent = '[data-workflow-trace] :is(button,input[type=number],label){box-sizing:border-box;min-width:var(--bh-size-target-minimum,1.5rem);min-height:var(--bh-size-target-minimum,1.5rem)}[data-workflow-trace] label{display:inline-flex;align-items:center}@media(any-pointer:coarse){[data-workflow-trace] :is(button,input[type=number],label){min-width:max(44px,var(--bh-size-target-touch,2.75rem));min-height:max(44px,var(--bh-size-target-touch,2.75rem))}}';
    style.textContent += '[data-workflow-trace] [data-trace-direction][aria-pressed=true]{box-shadow:var(--graphkit-segment-on-shadow,none)}[data-workflow-trace] :is(button,input):focus-visible{box-shadow:var(--graphkit-focus-ring,none)}[data-workflow-trace] [data-trace-direction][aria-pressed=true]:focus-visible{box-shadow:var(--graphkit-focus-ring,var(--graphkit-segment-on-shadow,none))}';
    parent.appendChild(style); entry = {style, users:0}; traceStyles.set(parent,entry);
  }
  entry.users++; const owned=entry; let released=false;
  return () => { if(released)return;released=true;if(--owned.users===0){owned.style.remove();traceStyles.delete(parent);} };
}

/** Independent trace controls; the host owns graph selection and trace calculation. */
export function createWorkflowTraceControl(host: HTMLElement, initial: WorkflowTraceControlOptions): WorkflowTraceControl {
  const doc=host.ownerDocument; const root=doc.createElement('section'); root.dataset.workflowTrace='';
  const status=doc.createElement('div');status.setAttribute('role','status');const directions=doc.createElement('div');directions.setAttribute('role','group');
  const buttons=new Map<WorkflowTraceDirection,HTMLButtonElement>();
  for (const direction of ['in','out','both'] as const) { const button=doc.createElement('button');button.type='button';button.dataset.traceDirection=direction;buttons.set(direction,button);directions.append(button); }
  const minus=doc.createElement('button');minus.type='button';minus.dataset.traceDecrease='';minus.append(createWorkflowChromeIcon(doc, 'minus'));
  const input=doc.createElement('input');input.type='number';input.min='1';input.step='1';
  const plus=doc.createElement('button');plus.type='button';plus.dataset.traceIncrease='';plus.append(createWorkflowChromeIcon(doc, 'plus'));
  const allLabel=doc.createElement('label');const all=doc.createElement('input');all.type='checkbox';all.dataset.traceAll='';all.style.accentColor='var(--graphkit-trace-bar-accent, var(--graphkit-accent, var(--bh-color-border-selected)))';const allText=doc.createElement('span');allLabel.append(all,allText);
  const clear=doc.createElement('button');clear.type='button';clear.dataset.traceClear='';const clearLabel=doc.createElement('span');const clearKey=doc.createElement('kbd');clearKey.dataset.traceClearKey='';Object.assign(clearKey.style,{font:'inherit',fontFamily:'var(--graphkit-font-mono, inherit)',fontWeight:'var(--graphkit-kbd-font-weight, inherit)',padding:'var(--graphkit-kbd-padding, 0)',background:'var(--graphkit-kbd-fill, transparent)',borderStyle:'solid',borderColor:'var(--graphkit-kbd-border, var(--bh-color-border))',borderWidth:'var(--graphkit-kbd-border-width, 0)'});clear.append(clearLabel,clearKey);
  Object.assign(root.style,{font:'var(--bh-font-label-default)',display:'flex',boxSizing:'border-box',maxWidth:'100%',minWidth:'0',fontSize:'var(--graphkit-chrome-font-size, inherit)',alignItems:'center',flexWrap:'wrap',gap:'var(--bh-space-100)',padding:'var(--graphkit-trace-bar-padding, var(--bh-space-100))',background:'var(--graphkit-chrome-bg, var(--bh-diagram-panel-bg))',color:'var(--graphkit-chrome-fg, var(--bh-diagram-node-title))',border:'var(--bh-border-width-default) solid var(--graphkit-chrome-border, var(--bh-diagram-panel-border))',borderRadius:'var(--graphkit-trace-bar-radius, var(--bh-radius-100))',boxShadow:'var(--graphkit-chrome-shadow, var(--bh-elevation-shadow-overlay))'});
  for (const control of [...buttons.values(),minus,input,plus,clear]) Object.assign(control.style,{font:'inherit',color:'var(--graphkit-chrome-fg, var(--bh-diagram-node-title))',background:'var(--graphkit-chrome-bg, var(--bh-diagram-node-fill))',border:'var(--bh-border-width-default) solid var(--graphkit-chrome-border, var(--bh-diagram-node-border))',borderRadius:'var(--graphkit-trace-bar-control-radius, var(--bh-radius-100))',padding:'var(--bh-space-050) var(--bh-space-100)'});
  Object.assign(status.style,{minWidth:'0',maxWidth:'100%',overflowWrap:'anywhere'});
  Object.assign(directions.style,{display:'flex',flexWrap:'wrap',minWidth:'0',maxWidth:'100%',gap:'var(--graphkit-segment-gap, 0px)',padding:'var(--graphkit-segment-padding, 0px)',background:'var(--graphkit-trace-bar-track, transparent)',borderRadius:'var(--graphkit-trace-bar-control-radius, var(--bh-radius-100))'});
  for (const button of buttons.values()) button.style.padding='var(--graphkit-segment-item-padding, var(--bh-space-050) var(--bh-space-100))';
  for (const button of buttons.values()) Object.assign(button.style,{maxWidth:'100%',whiteSpace:'normal',overflowWrap:'anywhere'});
  for (const button of [minus,plus]) button.style.height='var(--graphkit-trace-bar-control-height, auto)';
  clear.style.display='inline-flex';clear.style.alignItems='center';
  clear.style.fontWeight='var(--graphkit-control-font-weight, inherit)';
  clear.style.background='var(--graphkit-trace-bar-track, var(--graphkit-chrome-bg, var(--bh-diagram-node-fill)))';
  clear.style.color='var(--graphkit-trace-bar-muted, var(--graphkit-chrome-fg, var(--bh-diagram-node-title)))';
  input.style.width='4rem';
  for (const control of [...buttons.values(),minus,input,plus,all,clear]) {
    control.addEventListener('focus',()=>{if(control.matches(':focus-visible')){control.style.outline='var(--graphkit-focus-outline, var(--graphkit-contrast-focus-width, var(--bh-border-width-focused)) solid var(--bh-color-border-focus))';control.style.outlineOffset='var(--graphkit-focus-outline-offset, var(--bh-state-focus-offset))';}});
    control.addEventListener('blur',()=>{control.style.outline='';control.style.outlineOffset='';});
  }
  root.append(status,directions,minus,input,plus,allLabel,clear);host.append(root);
  let options=initial;let value=initial.trace ? {direction:initial.trace.direction,depth:initial.trace.depth} : null;let finite=typeof value?.depth==='number' && Number.isFinite(value.depth) ? Math.max(1,Math.floor(value.depth)) : 1;let destroyed=false;let revision=0;
  // Document.activeElement is the shadow host when the control lives in a shadow tree.
  const activeElement=(): Element | null => { const tree=root.getRootNode(); return tree.nodeType===11 && 'activeElement' in tree ? (tree as ShadowRoot).activeElement : doc.activeElement; };
  let movingFocus=false;
  const moveFocusOut=()=>{if(movingFocus || !root.contains(activeElement()))return;movingFocus=true;try{const fallback=options.focusFallback?.() ?? host.closest<HTMLElement>('.graphkit-canvas');if(root.isConnected && root.contains(activeElement()) && fallback?.isConnected&&!root.contains(fallback))fallback.focus({preventScroll:true});}finally{movingFocus=false;}};
  const render=()=>{const frame=revision;const renderedValue=value;const text={...defaults,...options.texts};const focused=activeElement(); if(!options.trace)moveFocusOut();if(destroyed||revision!==frame||value!==renderedValue)return;root.hidden=!options.trace; root.style.display=options.trace ? 'flex' : 'none'; root.setAttribute('aria-label',text.title);if (!options.trace || !value) return;
    const statusText=text.status(options.trace.id,options.trace.nodeCount,options.trace.total);if(destroyed||revision!==frame||value!==renderedValue)return;
    const id=options.trace.id; let parts: [string,string] | undefined;
    if (text.status === defaults.status) parts=['Tracing ',statusText.slice('Tracing '.length+id.length)];
    else if (text.statusIdMode === 'vue-flow') {
      const marker='\uE000\uE001'; let probe: string | undefined;
      try { probe=text.status(marker,options.trace.nodeCount,options.trace.total); } catch { /* A host formatter may only accept real IDs. */ }
      if(destroyed||revision!==frame||value!==renderedValue)return;
      if(typeof probe==='string') { const at=probe.indexOf(marker); if(at>=0 && probe.indexOf(marker,at+marker.length)<0) { const before=probe.slice(0,at),after=probe.slice(at+marker.length); if(before+id+after===statusText) parts=[before,after]; } }
    }
    if (parts) {
      const idElement=doc.createElement('span'); idElement.dataset.traceId=''; idElement.textContent=id; idElement.style.fontFamily='var(--graphkit-font-mono, inherit)';
      status.replaceChildren(doc.createTextNode(parts[0]),idElement,doc.createTextNode(parts[1]));
    } else status.textContent=statusText;
    directions.setAttribute('aria-label',text.direction);
    for(const [direction,button] of buttons){const selected=value.direction===direction;button.textContent=text[direction];button.title=text[`${direction}Title`];button.setAttribute('aria-pressed',String(selected));button.style.background=selected?'var(--graphkit-segment-on-bg, var(--graphkit-chrome-bg, var(--bh-button-background-selected)))':'var(--graphkit-chrome-bg, var(--bh-diagram-node-fill))';button.style.color=selected?'var(--graphkit-chrome-fg, var(--bh-diagram-node-title))':'var(--graphkit-segment-fg, var(--graphkit-trace-bar-muted, var(--graphkit-chrome-fg, var(--bh-diagram-node-title))))';button.style.borderColor=selected?'var(--bh-button-border-selected)':'var(--bh-diagram-node-border)';button.style.borderWidth=selected?'var(--bh-border-width-selected)':'var(--bh-border-width-default)';button.style.fontWeight=selected?'var(--graphkit-control-font-weight, var(--bh-font-weight-semibold))':'var(--graphkit-control-font-weight, inherit)';}
    input.setAttribute('aria-label',text.depth);input.value=String(finite);input.disabled=value.depth==='all';input.style.color=input.disabled?'var(--graphkit-trace-bar-muted, var(--graphkit-chrome-fg, var(--bh-diagram-node-title)))':'var(--graphkit-chrome-fg, var(--bh-diagram-node-title))';all.checked=value.depth==='all';allText.textContent=text.all;
    minus.setAttribute('aria-label',text.decrease);plus.setAttribute('aria-label',text.increase);minus.disabled=value.depth==='all'||finite<=1;plus.disabled=value.depth==='all';for(const stepper of [minus,plus]) stepper.style.color=stepper.disabled?'var(--graphkit-trace-bar-muted, var(--graphkit-chrome-fg, var(--bh-diagram-node-title)))':'var(--graphkit-chrome-fg, var(--bh-diagram-node-title))';clearLabel.textContent=text.clear+(options.clearShortcut?' ':'');clearKey.textContent=options.clearShortcut ?? '';clearKey.hidden=!options.clearShortcut;
    if ((focused===input&&input.disabled)||(focused===minus&&minus.disabled)||(focused===plus&&plus.disabled)) (value.depth==='all'?all:input).focus({preventScroll:true});
  };
  const change=(next:{direction:WorkflowTraceDirection;depth:WorkflowTraceDepth})=>{if(destroyed||!value)return;const previous=value;const previousFinite=finite;const before=revision;value=next;if(typeof next.depth==='number')finite=next.depth;let accepted: void | boolean;try{render();if(destroyed||revision!==before||value!==next)return;accepted=options.onChange({...next});}catch(error){if(!destroyed&&revision===before&&value===next){value=previous;finite=previousFinite;try{render();}catch(rollbackError){throw new AggregateError([error,rollbackError],'Trace change and rollback rendering failed.');}}throw error;}if(accepted===false&&!destroyed&&revision===before&&value===next){value=previous;finite=previousFinite;render();}};
  for(const [direction,button] of buttons)button.addEventListener('click',()=>{if(value)change({...value,direction});});
  minus.addEventListener('click',()=>{if(value)change({...value,depth:Math.max(1,finite-1)});});plus.addEventListener('click',()=>{if(value)change({...value,depth:finite+1});});
  input.addEventListener('change',()=>{const next=input.valueAsNumber;if(value && Number.isFinite(next))change({...value,depth:Math.max(1,Math.floor(next))});else render();});
  all.addEventListener('change',()=>{if(value)change({...value,depth:all.checked?'all':finite});});clear.addEventListener('click',()=>{if(!destroyed)options.onClear();});
  let releaseStyles: (() => void) | undefined;
  try { releaseStyles=acquireTraceStyles(host); render(); } catch(error) { releaseStyles?.(); root.remove(); throw error; }
  return {update(next){if(destroyed)throw new Error('Trace control has been destroyed.');revision++;options=next;value=next.trace?{direction:next.trace.direction,depth:next.trace.depth}:null;if(typeof value?.depth==='number'&&Number.isFinite(value.depth))finite=Math.max(1,Math.floor(value.depth));render();},destroy(){if(destroyed)return;try{moveFocusOut();}finally{destroyed=true;root.remove();releaseStyles?.();}}};
}
