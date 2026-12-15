import { createWorkflowCanvas, createWorkflowRendererRegistry, type WorkflowCanvasRendererContext } from '../src/index.js';

const outcomes: Array<{ mode: string; operation: string; initial: boolean; expectedFocus: boolean; disposed: number; classifiedOutside: boolean }> = [];
for (const mode of ['open', 'closed'] as const) for (const operation of ['replace', 'remove'] as const) for (const destination of ['default', 'shadow', 'outside', 'nested', 'outer', 'label', 'label-nested', 'label-blur', 'label-return', 'outside-last'] as const) {
  const outerHost = document.createElement('div'); document.body.append(outerHost);
  const outerRoot = outerHost.attachShadow({mode:'closed'}); const outerButton = document.createElement('button'); outerRoot.append(outerButton);
  const shell = document.createElement('div'); outerRoot.append(shell);
  const shadow = shell.attachShadow({ mode });
  const host = document.createElement('div'); host.style.cssText = 'width:800px;height:400px'; shadow.append(host);
  const shadowButton = document.createElement('button'); shadow.append(shadowButton);
  const outside = document.createElement('button'); document.body.append(outside);
  const nestedHost = document.createElement('div'); shadow.append(nestedHost);
  const nestedRoot = nestedHost.attachShadow({mode:'closed'}); const nestedButton = document.createElement('button'); nestedRoot.append(nestedButton);
  let disposed = 0; let classifiedOutside = false; let labelButton!: HTMLButtonElement; let labelNestedButton!: HTMLButtonElement;
  const renderers = createWorkflowRendererRegistry<WorkflowCanvasRendererContext>(() => {});
  renderers.register('edge-label', 'button', container => {
    const foreign = document.createElementNS('http://www.w3.org/2000/svg', 'foreignObject');
    foreign.setAttribute('width', '120'); foreign.setAttribute('height', '50');
    const button = document.createElement('button'); button.textContent = 'Action'; foreign.append(button); labelButton = document.createElement('button'); foreign.append(labelButton); const labelHost = document.createElement('div'); foreign.append(labelHost); const labelRoot = labelHost.attachShadow({mode:'closed'}); labelNestedButton = document.createElement('button'); labelRoot.append(labelNestedButton); container.append(foreign);
    return { update() {}, dispose() { disposed++; const classify = () => { classifiedOutside = !container.contains(shadow.activeElement); }; for (const tree of [document, outerRoot, shadow]) tree.addEventListener('focusin', classify, true); if (destination === 'shadow') shadowButton.focus(); if (destination === 'outside') outside.focus(); if (destination === 'nested') nestedButton.focus(); if (destination === 'outer') outerButton.focus(); if (destination === 'label') labelButton.focus(); if (destination === 'label-nested') labelNestedButton.focus(); if (destination === 'label-blur') { button.blur(); labelNestedButton.focus(); } if (destination === 'label-return') { outside.focus(); labelNestedButton.focus(); } if (destination === 'outside-last') { labelNestedButton.focus(); outside.focus(); } for (const tree of [document, outerRoot, shadow]) tree.removeEventListener('focusin', classify, true); } };
  });
  const canvas = createWorkflowCanvas(host, { nodes: [{id:'a',label:'A',position:{x:0,y:0}},{id:'b',label:'B',position:{x:300,y:0}}], edges: [{id:'e',source:'a',target:'b',labelType:'button'}] }, { renderers, jumps:false });
  const button = host.querySelector<HTMLButtonElement>('[data-renderer-edge-label="e"] button')!;
  button.focus(); const initial = shadow.activeElement === button;
  if (operation === 'replace') canvas.graphState.updateEdge('e', { labelType: undefined }); else canvas.graphState.removeEdge('e');
  const expected = operation === 'replace' ? host.querySelector('[data-edge-hit="e"]') : host.querySelector('.graphkit-canvas');
  const expectedFocus = ['default', 'label', 'label-nested', 'label-blur', 'label-return'].includes(destination) ? shadow.activeElement === expected : destination === 'shadow' ? shadow.activeElement === shadowButton : (destination === 'outside' || destination === 'outside-last') ? document.activeElement === outside : destination === 'outer' ? outerRoot.activeElement === outerButton : nestedRoot.activeElement === nestedButton;
  outcomes.push({ mode, operation: `${operation}:${destination}`, initial, expectedFocus, disposed, classifiedOutside });
  canvas.destroy(); outerHost.remove(); outside.remove();
}
document.querySelector('#result')!.textContent = JSON.stringify(outcomes);
