import { createWorkflowNodeCardRenderer } from '../src/node-card.js';
const host=document.querySelector<HTMLElement>('#host')!;
const add=(id:string,tone:string,tones?:Record<string,{background:string;color:string}>)=>{
  const slot=document.createElement('div');slot.dataset.slot=id;host.append(slot);
  const card=createWorkflowNodeCardRenderer({look:()=>({title:id,icon:'X',tone}),tones});
  const node={id,label:id,position:{x:0,y:0}};
  const handle=card.factory(slot,{id,type:'card',state:node,geometry:{x:0,y:0,width:200,height:80},commands:{selectNode(){},requestMeasurement(){}}});
  return {slot,card,handle};
};
const cards=[add('source','vendor'),add('builtin','blue'),add('mapped','vendor',{vendor:{background:'rgb(1, 2, 3)',color:'rgb(4, 5, 6)'}}),add('unsafe','bad);color:red')];
Object.assign(window,{fixture:{theme(bg:string,fg:string){host.style.setProperty('--graphkit-tone-vendor-bg',bg);host.style.setProperty('--graphkit-tone-vendor-fg',fg)},overview(){for(const c of cards)c.card.setZoom(.5)},read(id:string){const item=cards.find(c=>c.slot.dataset.slot===id)!;const part=item.slot.querySelector<HTMLElement>(item.card && item.slot.querySelector('[data-detail=overview]') ? '[data-card-overview] [data-card-field=icon]' : '[data-card-rows] [data-card-field=icon]')!;const style=getComputedStyle(part);return {bg:style.backgroundColor,fg:style.color,raw:part.getAttribute('style')}},destroy(){for(const c of cards)c.handle.dispose()}}});
