// @vitest-environment jsdom
import { expect, it, vi } from 'vitest';
import { createWorkflowTraceControl } from '../trace-control.js';

it('does not roll back a newer reentrant gesture when the previous request is rejected', () => {
  const host = document.createElement('div'); document.body.append(host); let nested = false;
  const control = createWorkflowTraceControl(host, { trace: { id: 'a', direction: 'both', depth: 1, nodeCount: 1, total: 1 }, onChange(value) {
    if (value.direction === 'in' && !nested) { nested = true; host.querySelector<HTMLButtonElement>('[data-trace-direction=out]')!.click(); return false; }
    return true;
  }, onClear() {} });
  try {
    host.querySelector<HTMLButtonElement>('[data-trace-direction=in]')!.click();
    expect(host.querySelector('[data-trace-direction=out]')?.getAttribute('aria-pressed')).toBe('true');
  } finally { control.destroy(); host.remove(); }
});
it('retains a newer reentrant gesture when the previous callback throws', () => {
  const host = document.createElement('div'); document.body.append(host); const error = new Error('old request failed'); let nested = false;
  const report = vi.fn((event: ErrorEvent) => event.preventDefault()); window.addEventListener('error', report);
  const control = createWorkflowTraceControl(host, { trace: { id: 'a', direction: 'both', depth: 1, nodeCount: 1, total: 1 }, onChange(value) {
    if (value.direction === 'in' && !nested) { nested = true; host.querySelector<HTMLButtonElement>('[data-trace-direction=out]')!.click(); throw error; }
    return true;
  }, onClear() {} });
  try {
    host.querySelector<HTMLButtonElement>('[data-trace-direction=in]')!.click();
    expect(report.mock.calls[0]?.[0].error).toBe(error);
    expect(host.querySelector('[data-trace-direction=out]')?.getAttribute('aria-pressed')).toBe('true');
  } finally { control.destroy(); host.remove(); window.removeEventListener('error', report); }
});
it('restores the original trace when both nested and outer gestures are rejected', () => {
  const host = document.createElement('div'); document.body.append(host); let nested = false;
  const control = createWorkflowTraceControl(host, { trace: { id: 'a', direction: 'both', depth: 1, nodeCount: 1, total: 1 }, onChange(value) {
    if (value.direction === 'in' && !nested) { nested = true; host.querySelector<HTMLButtonElement>('[data-trace-direction=out]')!.click(); }
    return false;
  }, onClear() {} });
  try {
    host.querySelector<HTMLButtonElement>('[data-trace-direction=in]')!.click();
    expect(host.querySelector('[data-trace-direction=both]')?.getAttribute('aria-pressed')).toBe('true');
  } finally { control.destroy(); host.remove(); }
});
it('does not publish the older gesture when status rendering starts a newer one', () => {
  const host = document.createElement('div'); document.body.append(host); const onChange = vi.fn(); let nested = false;
  const control = createWorkflowTraceControl(host, { trace: { id: 'a', direction: 'both', depth: 1, nodeCount: 1, total: 1 }, onChange, onClear() {}, texts: { status() {
    if (nested) { nested = false; host.querySelector<HTMLButtonElement>('[data-trace-direction=out]')!.click(); }
    return 'trace';
  } } });
  try {
    nested = true; host.querySelector<HTMLButtonElement>('[data-trace-direction=in]')!.click();
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith({ direction: 'out', depth: 1 });
    expect(host.querySelector('[data-trace-direction=out]')?.getAttribute('aria-pressed')).toBe('true');
  } finally { control.destroy(); host.remove(); }
});

it.each([false, true])('renders a rejected trace rollback once even when it throws (reentrant update: %s)', reentrant => {
  const host = document.createElement('div'); document.body.append(host); const error = new Error('rollback render'); let calls = 0;
  const report = vi.fn((event: ErrorEvent) => event.preventDefault()); window.addEventListener('error', report);
  const base = { trace: { id: 'a', direction: 'out' as const, depth: 1, nodeCount: 1, total: 1 }, onChange: () => false, onClear() {} };
  let control: ReturnType<typeof createWorkflowTraceControl>;
  control = createWorkflowTraceControl(host, { ...base, texts: { status() { calls++; if (calls === 3) { if (reentrant) control.update({ ...base, trace: { ...base.trace, direction: 'both' } }); throw error; } return 'trace'; } } });
  try {
    host.querySelector<HTMLButtonElement>('[data-trace-direction=in]')!.click();
    expect(report.mock.calls[0]?.[0].error).toBe(error); expect(calls).toBe(3);
    if (reentrant) expect(host.querySelector('[data-trace-direction=both]')?.getAttribute('aria-pressed')).toBe('true');
  } finally { control.destroy(); host.remove(); window.removeEventListener('error', report); }
});

it('rolls back a failed trace render before accepting the next gesture', () => {
  const host = document.createElement('div'); document.body.append(host); const onChange = vi.fn(); const error = new Error('translation failed'); let fail = false;
  const report = vi.fn((event: ErrorEvent) => event.preventDefault()); window.addEventListener('error', report);
  const control = createWorkflowTraceControl(host, { trace: { id: 'a', direction: 'out', depth: 1, nodeCount: 1, total: 1 }, onChange, onClear() {}, texts: { status() { if (fail) { fail = false; throw error; } return 'trace'; } } });
  try {
    fail = true; host.querySelector<HTMLButtonElement>('[data-trace-direction=in]')!.click();
    expect(report.mock.calls[0]?.[0].error).toBe(error); expect(onChange).not.toHaveBeenCalled();
    expect(host.querySelector('[data-trace-direction=out]')?.getAttribute('aria-pressed')).toBe('true');
    host.querySelector<HTMLButtonElement>('[data-trace-increase]')!.click(); expect(onChange).toHaveBeenLastCalledWith({ direction: 'out', depth: 2 });
  } finally { control.destroy(); host.remove(); window.removeEventListener('error', report); }
});

it('preserves a reentrant trace update when the old status callback throws', () => {
  const host = document.createElement('div'); document.body.append(host); const onChange = vi.fn(); const error = new Error('old render'); let replace = false;
  const report = vi.fn((event: ErrorEvent) => event.preventDefault()); window.addEventListener('error', report);
  const base = { trace: { id: 'a', direction: 'out' as const, depth: 1, nodeCount: 1, total: 1 }, onChange, onClear() {} };
  let control: ReturnType<typeof createWorkflowTraceControl>;
  control = createWorkflowTraceControl(host, { ...base, texts: { status() { if (replace) { replace = false; control.update({ ...base, trace: { ...base.trace, direction: 'both' } }); throw error; } return 'trace'; } } });
  try {
    replace = true; host.querySelector<HTMLButtonElement>('[data-trace-direction=in]')!.click();
    expect(report.mock.calls[0]?.[0].error).toBe(error); expect(onChange).not.toHaveBeenCalled();
    host.querySelector<HTMLButtonElement>('[data-trace-increase]')!.click(); expect(onChange).toHaveBeenLastCalledWith({ direction: 'both', depth: 2 });
  } finally { control.destroy(); host.remove(); window.removeEventListener('error', report); }
});

it('does not send a stale trace change when status rendering destroys the control', () => {
  const host = document.createElement('div'); document.body.append(host); const onChange = vi.fn(); let shouldDestroy = false;
  let control: ReturnType<typeof createWorkflowTraceControl>;
  control = createWorkflowTraceControl(host, { trace: { id: 'a', direction: 'out', depth: 1, nodeCount: 1, total: 1 }, onChange, onClear() {}, texts: { status() { if (shouldDestroy) control.destroy(); return 'trace'; } } });
  try { shouldDestroy = true; host.querySelector<HTMLButtonElement>('[data-trace-direction=in]')!.click(); expect(onChange).not.toHaveBeenCalled(); }
  finally { control.destroy(); host.remove(); }
});

it('keeps a reentrant trace update instead of publishing or rendering the previous change', () => {
  const host = document.createElement('div'); document.body.append(host); const onChange = vi.fn(); let update = false;
  let control: ReturnType<typeof createWorkflowTraceControl>;
  const base = { trace: { id: 'a', direction: 'out' as const, depth: 1, nodeCount: 1, total: 1 }, onChange, onClear() {} };
  control = createWorkflowTraceControl(host, { ...base, texts: { status() { if (update) { update = false; control.update({ ...base, trace: { ...base.trace, id: 'b', direction: 'both' } }); } return 'old'; } } });
  try {
    update = true; host.querySelector<HTMLButtonElement>('[data-trace-direction=in]')!.click();
    expect(onChange).not.toHaveBeenCalled(); expect(host.querySelector('[data-trace-direction=both]')?.getAttribute('aria-pressed')).toBe('true');
    expect(host.querySelector('[role=status]')?.textContent).toContain('b');
  } finally { control.destroy(); host.remove(); }
});

it('localizes direction tooltips on runtime update while preserving selected state', () => {
  const host = document.createElement('div'); document.body.append(host);
  const base = { trace: { id: 'a', direction: 'out' as const, depth: 1, nodeCount: 1, total: 2 }, onChange() {}, onClear() {} };
  const control = createWorkflowTraceControl(host, base);
  const direction = (name: string) => host.querySelector<HTMLButtonElement>(`[data-trace-direction=${name}]`)!;
  expect(direction('in').title).toBe('Nodes that lead to this one');
  expect(direction('out').title).toBe('Nodes that follow this one');
  expect(direction('both').title).toBe('In and out');
  direction('out').focus();
  control.update({ ...base, texts: { inTitle: 'Trước bước này', outTitle: 'Sau bước này', bothTitle: 'Cả hai chiều' } });
  expect([direction('in').title, direction('out').title, direction('both').title]).toEqual(['Trước bước này', 'Sau bước này', 'Cả hai chiều']);
  expect(direction('out').getAttribute('aria-pressed')).toBe('true'); expect(document.activeElement).toBe(direction('out'));
  control.update(base); expect(direction('in').title).toBe('Nodes that lead to this one');
  control.destroy(); host.remove();
});

it('restores empty or non-finite depth without changing the trace, and commits finite edits on change', () => {
  const host = document.createElement('div'); document.body.append(host); const onChange = vi.fn();
  const control = createWorkflowTraceControl(host, { trace: { id: 'a', direction: 'out', depth: 3, nodeCount: 2, total: 2 }, onChange, onClear() {} });
  const input = host.querySelector<HTMLInputElement>('input[type=number]')!; input.focus();
  input.value = ''; input.dispatchEvent(new Event('change', { bubbles: true }));
  expect(input.value).toBe('3'); expect(onChange).not.toHaveBeenCalled(); expect(document.activeElement).toBe(input);
  input.value = '3.9'; input.dispatchEvent(new Event('blur')); expect(onChange).not.toHaveBeenCalled();
  input.dispatchEvent(new Event('change', { bubbles: true })); expect(onChange).toHaveBeenLastCalledWith({ direction: 'out', depth: 3 }); expect(input.value).toBe('3');
  input.value = '0'; input.dispatchEvent(new Event('change', { bubbles: true })); expect(onChange).toHaveBeenLastCalledWith({ direction: 'out', depth: 1 });
  onChange.mockClear(); const nonFinite = vi.spyOn(input, 'valueAsNumber', 'get').mockReturnValue(Infinity);
  input.dispatchEvent(new Event('change', { bubbles: true })); expect(onChange).not.toHaveBeenCalled(); expect(input.value).toBe('1'); nonFinite.mockRestore();
  input.value = '20'; input.dispatchEvent(new Event('change', { bubbles: true })); expect(onChange).toHaveBeenLastCalledWith({ direction: 'out', depth: 20 });
  control.destroy(); host.remove();
});

it('changes direction and depth, restores finite depth after all, and clears the trace', () => {
  const host=document.createElement('div');document.body.append(host);const changes: unknown[]=[];let cleared=0;
  const control=createWorkflowTraceControl(host,{trace:{id:'a',direction:'out',depth:2,nodeCount:3,total:5},onChange:value=>{changes.push(value);},onClear:()=>cleared++});
  host.querySelector<HTMLButtonElement>('[data-trace-direction=in]')!.click();expect(changes.at(-1)).toEqual({direction:'in',depth:2});
  const all=host.querySelector<HTMLInputElement>('[data-trace-all]')!;all.checked=true;all.dispatchEvent(new Event('change',{bubbles:true}));expect(changes.at(-1)).toEqual({direction:'in',depth:'all'});
  all.checked=false;all.dispatchEvent(new Event('change',{bubbles:true}));expect(changes.at(-1)).toEqual({direction:'in',depth:2});
  host.querySelector<HTMLButtonElement>('[data-trace-increase]')!.click();expect(changes.at(-1)).toEqual({direction:'in',depth:3});
  host.querySelector<HTMLButtonElement>('[data-trace-clear]')!.click();expect(cleared).toBe(1);control.destroy();host.remove();
});

it('renders host-owned trace updates and localized accessible labels', () => {
  const host=document.createElement('div');document.body.append(host);const control=createWorkflowTraceControl(host,{trace:null,onChange:()=>{},onClear:()=>{}});
  expect(host.querySelector<HTMLElement>('[data-workflow-trace]')!.hidden).toBe(true);
  control.update({trace:{id:'b',direction:'both',depth:'all',nodeCount:2,total:4},onChange:()=>{},onClear:()=>{},texts:{depth:'Độ sâu',clear:'Xóa'}});
  expect(host.querySelector<HTMLElement>('[data-workflow-trace]')!.hidden).toBe(false);expect(host.querySelector('input[type=number]')?.getAttribute('aria-label')).toBe('Độ sâu');expect(host.querySelector('[data-trace-clear]')?.textContent).toBe('Xóa');
  control.destroy();host.remove();
});

it('restores the displayed setting when the host rejects a change', () => {
  const host=document.createElement('div');document.body.append(host);const control=createWorkflowTraceControl(host,{trace:{id:'a',direction:'out',depth:2,nodeCount:1,total:1},onChange:()=>false,onClear:()=>{}});
  host.querySelector<HTMLButtonElement>('[data-trace-direction=in]')!.click();expect(host.querySelector('[data-trace-direction=out]')?.getAttribute('aria-pressed')).toBe('true');control.destroy();host.remove();
});

it('retains meaningful focus when host updates disable a focused depth field or remove the trace', () => {
  const canvas=document.createElement('div');canvas.className='graphkit-canvas';canvas.tabIndex=0;const host=document.createElement('div');canvas.append(host);document.body.append(canvas);
  const base={trace:{id:'a',direction:'out' as const,depth:2 as const,nodeCount:1,total:2},onChange:()=>{},onClear:()=>{}};
  const control=createWorkflowTraceControl(host,base);const input=host.querySelector<HTMLInputElement>('input[type=number]')!;const all=host.querySelector<HTMLInputElement>('[data-trace-all]')!;
  input.focus();control.update({...base,trace:{...base.trace,depth:'all'}});expect(document.activeElement).toBe(all);
  control.update({...base,trace:null});expect(document.activeElement).toBe(canvas);expect(host.querySelector<HTMLElement>('[data-workflow-trace]')?.hidden).toBe(true);
  control.update(base);host.querySelector<HTMLButtonElement>('[data-trace-clear]')!.focus();control.destroy();expect(document.activeElement).toBe(canvas);canvas.remove();
});

it('exposes a localizable region and token-based keyboard focus treatment', () => {
  const host=document.createElement('div');document.body.append(host);
  const control=createWorkflowTraceControl(host,{trace:{id:'a',direction:'both',depth:1,nodeCount:1,total:1},onChange:()=>{},onClear:()=>{},texts:{title:'Điều khiển truy vết',all:'Tất cả'}});
  expect(host.querySelector('[data-workflow-trace]')?.getAttribute('aria-label')).toBe('Điều khiển truy vết');
  const direction=host.querySelector<HTMLButtonElement>('[data-trace-direction=both]')!;vi.spyOn(direction,'matches').mockReturnValue(true);direction.focus();expect(direction.style.outline).toContain('var(--bh-color-border-focus)');expect(direction.style.outlineOffset).toBe('var(--graphkit-focus-outline-offset, var(--bh-state-focus-offset))');
  expect(host.querySelector('input[type=checkbox]')?.closest('label')?.textContent).toBe('Tất cả');control.destroy();host.remove();
});


it.each(['open', 'closed'] as const)('preserves focus transitions inside a %s shadow root', mode => {
  const outer = document.createElement('div'); document.body.append(outer); const shadow = outer.attachShadow({ mode });
  const canvas = document.createElement('div'); canvas.className = 'graphkit-canvas'; canvas.tabIndex = 0; const host = document.createElement('div'); canvas.append(host); shadow.append(canvas);
  const base = { trace: { id: 'a', direction: 'out' as const, depth: 2 as number | 'all', nodeCount: 1, total: 2 }, onChange() {}, onClear() {} };
  const control = createWorkflowTraceControl(host, base); const input = host.querySelector<HTMLInputElement>('input[type=number]')!; const all = host.querySelector<HTMLInputElement>('[data-trace-all]')!;
  input.focus(); control.update({ ...base, trace: { ...base.trace, depth: 'all' } }); expect(shadow.activeElement).toBe(all);
  control.update({ ...base, trace: null }); expect(shadow.activeElement).toBe(canvas);
  control.update(base); host.querySelector<HTMLButtonElement>('[data-trace-clear]')!.focus(); control.destroy(); expect(shadow.activeElement).toBe(canvas); outer.remove();
});

it('does not steal focus if the fallback callback moves it elsewhere', () => {
  const outer = document.createElement('div'); document.body.append(outer); const shadow = outer.attachShadow({ mode: 'closed' });
  const host = document.createElement('div'); const elsewhere = document.createElement('button'); const fallback = document.createElement('button'); shadow.append(host, elsewhere, fallback);
  const base = { trace: { id: 'a', direction: 'out' as const, depth: 1, nodeCount: 1, total: 1 }, onChange() {}, onClear() {}, focusFallback: () => { elsewhere.focus(); return fallback; } };
  const control = createWorkflowTraceControl(host, base); host.querySelector<HTMLButtonElement>('[data-trace-clear]')!.focus();
  control.update({ ...base, trace: null }); expect(shadow.activeElement).toBe(elsewhere); control.destroy(); outer.remove();
});


it('allows a fallback callback to destroy the control without recursively moving focus', () => {
  const host = document.createElement('div'); document.body.append(host); let calls = 0;
  const base = { trace: { id: 'a', direction: 'out' as const, depth: 1, nodeCount: 1, total: 1 }, onChange() {}, onClear() {}, focusFallback: () => { calls++; control.destroy(); return host; } };
  const control = createWorkflowTraceControl(host, base); host.querySelector<HTMLButtonElement>('[data-trace-clear]')!.focus();
  control.update({ ...base, trace: null }); expect(calls).toBe(1); expect(host.querySelector('[data-workflow-trace]')).toBeNull(); host.remove();
});

it('shares Beehexa mouse/touch target styles and releases them after the last trace control', () => {
  const a=document.createElement('div'); const b=document.createElement('div'); document.body.append(a,b);
  const options={trace:{id:'a',direction:'out' as const,depth:1,nodeCount:1,total:2},onChange(){},onClear(){}};
  const first=createWorkflowTraceControl(a,options); const second=createWorkflowTraceControl(b,options);
  const styles=document.head.querySelectorAll<HTMLStyleElement>('[data-workflow-trace-style]'); expect(styles).toHaveLength(1);
  expect(styles[0]!.textContent).toContain('--bh-size-target-minimum'); expect(styles[0]!.textContent).toContain('--bh-size-target-touch'); expect(styles[0]!.textContent).toContain('any-pointer:coarse');
  first.destroy(); expect(document.head.querySelectorAll('[data-workflow-trace-style]')).toHaveLength(1);
  second.destroy(); expect(document.head.querySelectorAll('[data-workflow-trace-style]')).toHaveLength(0); a.remove();b.remove();
});

it('allows long trace identifiers and direction labels to wrap without changing their accessible text', () => {
  const host=document.createElement('div');document.body.append(host);
  const id='someextremelylongnonbreakingworkflowidentifier';const control=createWorkflowTraceControl(host,{trace:{id,direction:'out',depth:1,nodeCount:1,total:1},onChange(){},onClear(){},texts:{out:'Alongunbrokentranslateddirectionlabel'}});
  try {const root=host.querySelector<HTMLElement>('[data-workflow-trace]')!;const status=root.querySelector<HTMLElement>('[role=status]')!;const direction=root.querySelector<HTMLElement>('[data-trace-direction=out]')!;
    expect(root.style.maxWidth).toBe('100%');expect(status.style.overflowWrap).toBe('anywhere');expect(status.textContent).toContain(id);expect(direction.style.overflowWrap).toBe('anywhere');expect(direction.textContent).toBe('Alongunbrokentranslateddirectionlabel');
  } finally {control.destroy();host.remove();}
});

it('renders trace depth controls as decorative shared icons and keeps All native', () => {
  const host=document.createElement('div');document.body.append(host);
  const control=createWorkflowTraceControl(host,{trace:{id:'a',direction:'out',depth:1,nodeCount:1,total:1},onChange(){},onClear(){}});
  try {
    for (const selector of ['[data-trace-decrease]','[data-trace-increase]']) {
      const button=host.querySelector<HTMLButtonElement>(selector)!; const svg=button.querySelector('svg')!;
      expect(button.getAttribute('aria-label')).toBeTruthy(); expect(svg.getAttribute('viewBox')).toBe('0 0 16 16');
      expect(svg.getAttribute('stroke')).toBe('currentColor'); expect(svg.getAttribute('stroke-width')).toBe('1.5'); expect(svg.getAttribute('aria-hidden')).toBe('true');
    }
    expect(host.querySelector<HTMLInputElement>('[data-trace-all]')?.type).toBe('checkbox');
  } finally {control.destroy();host.remove();}
});

it('exposes the default traced ID as a themable element without changing status text', () => {
  const host=document.createElement('div');document.body.append(host);
  const control=createWorkflowTraceControl(host,{trace:{id:'1',direction:'out',depth:1,nodeCount:1,total:1},onChange(){},onClear(){}});
  try {
    const status=host.querySelector<HTMLElement>('[role=status]')!; const id=status.querySelector<HTMLElement>('[data-trace-id]')!;
    expect(status.textContent).toBe('Tracing 1 · 1 of 1 nodes'); expect(id.textContent).toBe('1'); expect(id.style.fontFamily).toContain('--graphkit-font-mono');
  } finally {control.destroy();host.remove();}
});

it('retains single calls and unmodified output for a custom status formatter', () => {
  const host=document.createElement('div');document.body.append(host); const formatter=vi.fn((id:string)=>`Step ${id.toUpperCase()}`);
  const control=createWorkflowTraceControl(host,{trace:{id:'ab',direction:'out',depth:1,nodeCount:1,total:1},onChange(){},onClear(){},texts:{status:formatter}});
  try {expect(formatter).toHaveBeenCalledTimes(1);expect(host.querySelector('[role=status]')?.textContent).toBe('Step AB');expect(host.querySelector('[data-trace-id]')).toBeNull();}
  finally {control.destroy();host.remove();}
});

it('optionally probes localized status to isolate the ID without changing text', () => {
  const host=document.createElement('div');document.body.append(host);const status=vi.fn((id:string,n:number,total:number)=>`Đang theo dõi ${id} · ${n}/${total}`);
  const control=createWorkflowTraceControl(host,{trace:{id:'1',direction:'out',depth:1,nodeCount:1,total:1},onChange(){},onClear(){},texts:{status,statusIdMode:'vue-flow'}});
  try {expect(status).toHaveBeenCalledTimes(2);expect(host.querySelector('[role=status]')?.textContent).toBe('Đang theo dõi 1 · 1/1');expect(host.querySelector('[data-trace-id]')?.textContent).toBe('1');}
  finally {control.destroy();host.remove();}
});

it.each(['throws','duplicate','changed'] as const)('keeps localized status as text when marker probe %s', mode => {
  const host=document.createElement('div');document.body.append(host);const status=(id:string)=>{if(id==='\uE000\uE001'){if(mode==='throws')throw Error('unknown ID');if(mode==='duplicate')return `${id} ${id}`;return `changed ${id}`;}return `Step ${id}`;};
  const control=createWorkflowTraceControl(host,{trace:{id:'a',direction:'out',depth:1,nodeCount:1,total:1},onChange(){},onClear(){},texts:{status,statusIdMode:'vue-flow'}});
  try {expect(host.querySelector('[role=status]')?.textContent).toBe('Step a');expect(host.querySelector('[data-trace-id]')).toBeNull();}
  finally {control.destroy();host.remove();}
});

it('does not overwrite a newer reentrant trace during marker probing', () => {
  const host=document.createElement('div');document.body.append(host);let control:ReturnType<typeof createWorkflowTraceControl>;let armed=false;
  const base={trace:{id:'a',direction:'out' as const,depth:1,nodeCount:1,total:1},onChange(){},onClear(){}};
  const status=(id:string)=>{if(id==='\uE000\uE001'&&armed){armed=false;control.update({...base,trace:{...base.trace,id:'new'}});}return `Step ${id}`;};
  control=createWorkflowTraceControl(host,{...base,texts:{status,statusIdMode:'vue-flow'}});
  try {armed=true;control.update({...base,texts:{status,statusIdMode:'vue-flow'}});expect(host.querySelector('[role=status]')?.textContent).toContain('new');}
  finally {control.destroy();host.remove();}
});

it('uses host-fit trace and segment variables with Beehexa fallbacks', () => {
  const host=document.createElement('div');document.body.append(host);
  const control=createWorkflowTraceControl(host,{trace:{id:'a',direction:'out',depth:1,nodeCount:1,total:1},onChange(){},onClear(){}});
  try {const root=host.querySelector<HTMLElement>('[data-workflow-trace]')!, group=host.querySelector<HTMLElement>('[role=group]')!, selected=host.querySelector<HTMLElement>('[data-trace-direction=out]')!;
    expect(root.style.padding).toContain('--graphkit-trace-bar-padding');expect(root.style.borderRadius).toContain('--graphkit-trace-bar-radius');expect(group.style.background).toContain('--graphkit-trace-bar-track');expect(document.querySelector('[data-workflow-trace-style]')?.textContent).toContain('--graphkit-segment-on-shadow');expect(selected.style.padding).toContain('--graphkit-segment-item-padding');
  } finally {control.destroy();host.remove();}
});

it('shows the host-formatted clear shortcut and updates or removes it dynamically', () => {
  const host=document.createElement('div');document.body.append(host);
  const base={trace:{id:'a',direction:'out' as const,depth:1,nodeCount:1,total:1},onChange(){},onClear(){}};
  const control=createWorkflowTraceControl(host,{...base,clearShortcut:'Esc'});
  try {const key=host.querySelector<HTMLElement>('[data-trace-clear-key]')!;expect(key.textContent).toBe('Esc');expect(key.hidden).toBe(false);expect(key.style.background).toContain('--graphkit-kbd-fill');
    control.update({...base,clearShortcut:'Ctrl + X'});expect(key.textContent).toBe('Ctrl + X');
    control.update(base);expect(key.hidden).toBe(true);expect(key.textContent).toBe('');expect(host.querySelector('[data-trace-clear]')?.textContent).toBe('Clear');
  } finally {control.destroy();host.remove();}
});
