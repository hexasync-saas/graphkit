// @vitest-environment jsdom
import { expect, it } from 'vitest';
import { createWorkflowCanvas } from '../canvas.js';

it('keeps trace clear hint synchronized with keymap and localization', () => {
  const host=document.createElement('div');document.body.append(host);
  const canvas=createWorkflowCanvas(host,{nodes:[{id:'a',label:'A',position:{x:0,y:0}}],edges:[]});
  try {
    canvas.trace('a',{direction:'out',depth:1});const key=()=>host.querySelector<HTMLElement>('[data-trace-clear-key]')!;
    expect(key().textContent).toBe('Esc');expect(key().hidden).toBe(false);
    canvas.setKeymap({clear:['ctrl+x','escape']});expect(key().textContent).toBe('Ctrl + x');
    canvas.setTexts({shortcuts:{keys:{ctrl:'Điều khiển'}}});expect(key().textContent).toBe('Điều khiển + x');
    canvas.setKeymap({clear:null});expect(key().hidden).toBe(true);expect(key().textContent).toBe('');
    canvas.setKeymap({});expect(key().textContent).toBe('Esc');expect(key().hidden).toBe(false);
  } finally {canvas.destroy();host.remove();}
});

it('preserves a newer keymap requested reentrantly while formatting the hint', () => {
  const host=document.createElement('div');document.body.append(host);const canvas=createWorkflowCanvas(host,{nodes:[{id:'a',label:'A',position:{x:0,y:0}}],edges:[]});
  let armed=false;let reads=0;const keys={get ctrl(){if(armed && ++reads===2){armed=false;canvas.setKeymap({clear:'alt+z'});}return 'Ctrl';}};
  try {canvas.trace('a',{direction:'out',depth:1});canvas.setTexts({shortcuts:{keys}});armed=true;canvas.setKeymap({clear:'ctrl+x'});expect(reads).toBe(2);expect(host.querySelector('[data-trace-clear-key]')?.textContent).toBe('Alt + z');}
  finally {canvas.destroy();host.remove();}
});
