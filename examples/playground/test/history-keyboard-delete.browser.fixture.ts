const host=document.querySelector<HTMLElement>('#host')!;
host.innerHTML=`<div id="canvas" style="width:800px;height:500px"></div><span id="status"></span><select id="decision"><option value="accept">accept</option><option value="reject">reject</option><option value="defer">defer</option></select><input type="checkbox" id="confirm-cut" checked>${['copy','cut','paste','undo','redo','insert','delete','group','reparent','align','add-external','external'].map(id=>`<button id="${id}"></button>`).join('')}`;
void (async()=>{await import('../demo/history-demo.js');
const hostButton=document.createElement('button');hostButton.textContent='Host action';document.querySelector('#canvas')!.append(hostButton);
Object.assign(window,{fixture:{insert:()=>document.querySelector<HTMLButtonElement>('#insert')!.click(),focusCanvas:()=>document.querySelector<HTMLElement>('.graphkit-canvas')!.focus(),hasAdded:()=>!!document.querySelector('[data-node-id^=added-]'),select:()=>{const n=document.querySelector<HTMLElement>('[data-node-id=fetch]')!;n.click();n.focus();},read:()=>({fetch:!!document.querySelector('[data-node-id=fetch]'),status:document.querySelector('#status')!.textContent}),undo:()=>document.querySelector<HTMLButtonElement>('#undo')!.click(),destroy:()=>window.dispatchEvent(new PageTransitionEvent('pagehide',{persisted:false}))}});
(window as any).fixture.focusHostButton=()=>hostButton.focus();

})();
