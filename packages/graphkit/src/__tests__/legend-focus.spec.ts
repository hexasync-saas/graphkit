// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createWorkflowLegend } from '../legend.js';

function setup(onOpenChange?: (open: boolean) => void) {
  const canvas = document.createElement('div'); canvas.className = 'graphkit-canvas'; canvas.tabIndex = 0;
  const host = document.createElement('div'); canvas.append(host); document.body.append(canvas);
  const legend = createWorkflowLegend(host, { nodes: [], edges: [] }, { open: true, onOpenChange });
  const section = host.querySelector<HTMLElement>('section')!; const close = section.querySelector<HTMLButtonElement>('button')!;
  return { canvas, host, legend, section, close };
}
afterEach(() => { document.body.replaceChildren(); vi.restoreAllMocks(); });
describe('legend focus', () => {
  it('returns focus to canvas when Close is activated', () => {
    const onOpenChange = vi.fn(); const f = setup(onOpenChange); f.close.focus(); f.close.click();
    expect(f.section.hidden).toBe(true); expect(document.activeElement).toBe(f.canvas); expect(onOpenChange).toHaveBeenCalledWith(false); f.legend.destroy();
  });
  it('returns focus when destroyed but leaves unrelated focus untouched', () => {
    const f = setup(); const other = document.createElement('button'); document.body.append(other); other.focus(); f.legend.setOpen(false);
    expect(document.activeElement).toBe(other); f.legend.setOpen(true); f.close.focus(); f.legend.destroy(); expect(document.activeElement).toBe(f.canvas);
  });
  it('preserves a newer open state when focus invokes a nested change', () => {
    const f = setup(); f.close.focus(); f.canvas.addEventListener('focus', () => f.legend.setOpen(true), { once: true });
    f.legend.setOpen(false); expect(f.section.hidden).toBe(false); f.legend.destroy();
  });
  it('leaves reentrant onOpenChange decisions intact', () => {
    let legend: ReturnType<typeof createWorkflowLegend>; const changes: boolean[] = [];
    const f = setup(open => { changes.push(open); if (!open) legend.setOpen(true); }); legend = f.legend;
    f.close.focus(); legend.setOpen(false); expect(f.section.hidden).toBe(false); expect(changes).toEqual([false, true]); legend.destroy();
  });
  it('does not select a focus fallback for a standalone legend', () => {
    const host = document.createElement('div'); document.body.append(host); const legend = createWorkflowLegend(host, { nodes: [], edges: [] }, { open: true });
    const close = host.querySelector('button')!; close.focus(); const bodyFocus = vi.spyOn(document.body, 'focus'); legend.setOpen(false);
    expect(bodyFocus).not.toHaveBeenCalled(); legend.destroy();
  });
});


it.each(['open', 'closed'] as const)('preserves legend focus in a %s shadow root across updates, close and destroy', mode => {
  const outer = document.createElement('div'); document.body.append(outer); const shadow = outer.attachShadow({ mode });
  const canvas = document.createElement('div'); canvas.className = 'graphkit-canvas'; canvas.tabIndex = 0; const host = document.createElement('div'); canvas.append(host); shadow.append(canvas);
  const legend = createWorkflowLegend(host, { nodes: [], edges: [] }, { open: true });
  host.querySelector<HTMLButtonElement>('button')!.focus(); legend.setTexts({ close: 'Close' }); expect(shadow.activeElement).toBe(host.querySelector('button'));
  legend.setOpen(false); expect(shadow.activeElement).toBe(canvas); legend.setOpen(true); host.querySelector<HTMLButtonElement>('button')!.focus(); legend.destroy(); expect(shadow.activeElement).toBe(canvas); outer.remove();
});

it('does not restore close focus when an icon factory moved focus during render', () => {
  const f = setup(); const other = document.createElement('button'); document.body.append(other); f.close.focus();
  f.legend.update({ nodes: [], edges: [], kinds: [{ kind: 'custom', label: 'Custom', icon: () => { other.focus(); return document.createElement('span'); } }] });
  expect(document.activeElement).toBe(other); f.legend.destroy();
});

it('uses Beehexa roles for the close button and its keyboard focus', () => {
  const host=document.createElement('div');document.body.append(host);
  const legend=createWorkflowLegend(host,{nodes:[],edges:[]},{open:true});
  try {
    const button=host.querySelector<HTMLButtonElement>('button')!;
    expect(button.style.width).toBe('var(--bh-size-target-touch)');expect(button.style.color).toBe('var(--graphkit-chrome-fg, var(--bh-color-icon))');
    button.dispatchEvent(new MouseEvent('mouseenter'));expect(button.style.background).toBe('var(--graphkit-chrome-hover, var(--bh-color-surface-overlay-hover))');
    button.dispatchEvent(new MouseEvent('mouseleave'));expect(button.style.backgroundColor).toBe('transparent');expect(button.style.backgroundImage).toBe('none');
    vi.spyOn(button, 'matches').mockReturnValue(true);button.focus();
    expect(button.style.outline).toContain('--bh-color-border-focus');expect(button.style.outlineOffset).toBe('var(--graphkit-focus-outline-offset, var(--bh-state-focus-offset))');
    legend.setTexts({close:'Đóng'});expect(document.activeElement?.getAttribute('aria-label')).toBe('Đóng');
  } finally {legend.destroy();host.remove();}
});

it('wraps long legend text and leaves wheel input to native scrolling', () => {
  const canvas=document.createElement('div');canvas.className='graphkit-canvas';document.body.append(canvas);const host=document.createElement('div');canvas.append(host);let bubbled=0;canvas.addEventListener('wheel',()=>bubbled++);
  const label='longnonbreakingworkflowkindidentifier';const legend=createWorkflowLegend(host,{nodes:[],edges:[],kinds:[{kind:'long',label}]},{open:true});
  try {const section=host.querySelector<HTMLElement>('section')!;const row=[...section.querySelectorAll('li')].find(element=>element.textContent?.includes(label))!;
    expect(section.style.overflowWrap).toBe('anywhere');expect(row.lastElementChild?.textContent).toBe(label);expect((row.lastElementChild as HTMLElement).style.overflowWrap).toBe('anywhere');
    const wheel=new WheelEvent('wheel',{bubbles:true,cancelable:true,deltaY:20});row.dispatchEvent(wheel);expect(wheel.defaultPrevented).toBe(false);expect(bubbled).toBe(0);
  } finally {legend.destroy();canvas.remove();}
});

it('restores the inline shadow after focus and preserves a host update during focus', () => {
  const host=document.createElement('div');document.body.append(host);const other=document.createElement('button');document.body.append(other);
  const legend=createWorkflowLegend(host,{nodes:[],edges:[]},{open:true});const close=host.querySelector<HTMLButtonElement>('button')!;
  try {
    vi.spyOn(close,'matches').mockReturnValue(true);close.style.setProperty('box-shadow','0 0 2px red');close.focus();
    expect(close.style.boxShadow).toBe('var(--graphkit-focus-ring, revert-layer)');close.dispatchEvent(new FocusEvent('focus'));other.focus();expect(close.style.getPropertyValue('box-shadow')).toBe('red 0px 0px 2px');expect(close.style.getPropertyPriority('box-shadow')).toBe('');
    close.focus();close.style.boxShadow='0 0 3px blue';other.focus();expect(close.style.boxShadow).toBe('blue 0px 0px 3px');
  } finally {legend.destroy();host.remove();other.remove();}
});
