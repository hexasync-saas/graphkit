// @vitest-environment jsdom
import { expect, it, vi } from 'vitest';
import { hasReducedMotionClass, observeReducedMotionClass } from '../motion-context.js';

it.each(['open', 'closed'] as const)('tracks page class through %s shadow root and shared observers', async mode => {
  const container=document.createElement('div');document.body.append(container);const tree=container.attachShadow({mode});const a=document.createElement('div');const b=document.createElement('div');tree.append(a,b);
  const first=observeReducedMotionClass(a);const second=observeReducedMotionClass(b);
  try {
    expect(hasReducedMotionClass(a)).toBe(false);document.body.classList.add('bh-motion-reduced');await Promise.resolve();await Promise.resolve();
    expect(hasReducedMotionClass(a)).toBe(true);expect(a.hasAttribute('data-workflow-reduced-motion')).toBe(true);expect(b.hasAttribute('data-workflow-reduced-motion')).toBe(true);
    first.destroy();document.body.classList.remove('bh-motion-reduced');await Promise.resolve();await Promise.resolve();
    expect(b.hasAttribute('data-workflow-reduced-motion')).toBe(false);expect(a.hasAttribute('data-workflow-reduced-motion')).toBe(false);
  } finally {first.destroy();second.destroy();container.remove();document.body.classList.remove('bh-motion-reduced');}
});
it('tracks open slot ancestors and host relocation', async () => {
  const a=document.createElement('div'), b=document.createElement('div'), host=document.createElement('div');document.body.append(a,b);a.className='bh-motion-reduced';a.append(host);
  const shadow=host.attachShadow({mode:'open'});shadow.innerHTML='<div class="slot-wrapper"><slot></slot></div>';const mount=document.createElement('div');host.append(mount);const control=observeReducedMotionClass(mount);
  try { expect(hasReducedMotionClass(mount)).toBe(true); b.append(host); await Promise.resolve();await Promise.resolve(); expect(mount.hasAttribute('data-workflow-reduced-motion')).toBe(false);
    shadow.querySelector('.slot-wrapper')!.classList.add('bh-motion-reduced');await Promise.resolve();await Promise.resolve();expect(mount.hasAttribute('data-workflow-reduced-motion')).toBe(true);
  } finally {control.destroy();a.remove();b.remove();}
});
it('discovers an open shadow slot added after mount and tracks reassignment', async () => {
  const host=document.createElement('div');document.body.append(host);const shadow=host.attachShadow({mode:'open'});const mount=document.createElement('div');host.append(mount);const monitor=observeReducedMotionClass(mount);
  try {
    expect(mount.hasAttribute('data-workflow-reduced-motion')).toBe(false);
    shadow.innerHTML='<section class="bh-motion-reduced"><slot></slot></section>';await Promise.resolve();await Promise.resolve();await Promise.resolve();
    expect(mount.hasAttribute('data-workflow-reduced-motion')).toBe(true);
    shadow.querySelector('section')!.classList.remove('bh-motion-reduced');await Promise.resolve();await Promise.resolve();expect(mount.hasAttribute('data-workflow-reduced-motion')).toBe(false);
  } finally {monitor.destroy();host.remove();}
});

it('can be destroyed reentrantly during a preference notification', async () => {
  const host=document.createElement('div');document.body.append(host);let calls=0;let monitor:ReturnType<typeof observeReducedMotionClass>;
  monitor=observeReducedMotionClass(host, reduced=>{if(reduced){calls++;monitor.destroy();}});
  try {document.body.classList.add('bh-motion-reduced');await Promise.resolve();await Promise.resolve();expect(calls).toBe(1);expect(host.hasAttribute('data-workflow-reduced-motion')).toBe(false);document.body.classList.remove('bh-motion-reduced');await Promise.resolve();await Promise.resolve();expect(calls).toBe(1);}
  finally {monitor.destroy();host.remove();document.body.classList.remove('bh-motion-reduced');}
});
it('cleans a failed observer setup and allows a later monitor to start', () => {
  const host=document.createElement('div');document.body.append(host);const spy=vi.spyOn(MutationObserver.prototype,'observe').mockImplementationOnce(()=>{throw new Error('observe failed');});
  try {expect(()=>observeReducedMotionClass(host)).toThrow(/observe failed/);spy.mockRestore();const monitor=observeReducedMotionClass(host);expect(host.hasAttribute('data-workflow-reduced-motion')).toBe(false);monitor.destroy();}
  finally {spy.mockRestore();host.remove();}
});

it('updates other canvases and restores observation when one preference callback throws', async () => {
  const a=document.createElement('div'),b=document.createElement('div');document.body.append(a,b);const failure=new Error('listener failed');
  const first=observeReducedMotionClass(a,()=>{throw failure;});const second=observeReducedMotionClass(b);
  try {document.body.classList.add('bh-motion-reduced');expect(()=>first.refresh()).toThrow(failure);expect(a.hasAttribute('data-workflow-reduced-motion')).toBe(true);expect(b.hasAttribute('data-workflow-reduced-motion')).toBe(true);
    first.destroy();document.body.classList.remove('bh-motion-reduced');await Promise.resolve();await Promise.resolve();expect(b.hasAttribute('data-workflow-reduced-motion')).toBe(false);
  } finally {first.destroy();second.destroy();a.remove();b.remove();document.body.classList.remove('bh-motion-reduced');}
});

it('tracks a reentrant move even when both old and new ancestry have the same preference', async () => {
  const first=document.createElement('div'),second=document.createElement('div'),host=document.createElement('div');document.body.append(first,second);second.className='bh-motion-reduced';first.append(host);
  const changes:boolean[]=[];const monitor=observeReducedMotionClass(host,reduced=>{changes.push(reduced);if(reduced)second.append(host);});
  try {first.classList.add('bh-motion-reduced');for(let i=0;i<5;i++)await Promise.resolve();expect(changes).toEqual([true]);
    second.classList.remove('bh-motion-reduced');for(let i=0;i<5;i++)await Promise.resolve();expect(changes).toEqual([true,false]);expect(host.hasAttribute('data-workflow-reduced-motion')).toBe(false);
  } finally {monitor.destroy();first.remove();second.remove();}
});
