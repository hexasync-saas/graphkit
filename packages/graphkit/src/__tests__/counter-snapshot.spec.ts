// @vitest-environment jsdom
import { expect, it, vi } from 'vitest';
import { mutableComputedStyleOf } from './mutable-computed-style.js';
import { snapshotWorkflowCounters } from '../counter-snapshot.js';

it('captures nested counters, siblings and hidden generated increments in order', () => {
  const parent = document.createElement('div'); const prior = document.createElement('div'); const hidden = document.createElement('div'); const scene = document.createElement('section');
  const row = document.createElement('div'); const nested = document.createElement('span'); const after = document.createElement('div'); row.append(nested); scene.append(row, after); parent.append(prior, hidden, scene); document.body.append(parent);
  const original = mutableComputedStyleOf(window.getComputedStyle.bind(window));
  const computed = vi.spyOn(window, 'getComputedStyle').mockImplementation((element, pseudo) => {
    if (!pseudo) {
      const style = original(element);
      if (element === parent) style.setProperty('counter-reset', 'n 4 other 1');
      if (element === prior) { style.setProperty('counter-increment', 'n 100'); style.setProperty('counter-set', 'n 8 other 3'); }
      if (element === nested) style.setProperty('counter-reset', 'n 2');
      return style;
    }
    const style = document.createElement('span').style; style.display = 'inline'; style.visibility = 'visible'; style.content = 'none';
    if (element === prior && pseudo === '::after') style.content = '"literal counter(unknown)"';
    if (element === hidden && pseudo === '::before') { style.content = '""'; style.visibility = 'hidden'; style.setProperty('counter-increment', 'n 2 other 2'); }
    if (element === row && pseudo === '::before') { style.content = String.raw`"Mục \"A\" " counter(n) " + " counter(other)`; style.setProperty('counter-increment', 'n 1'); }
    if (element === nested && pseudo === '::before') { style.content = String.raw`counters(n, "\2e ")`; style.setProperty('counter-increment', 'n 1'); }
    if (element === row && pseudo === '::after') { style.content = 'counter(other, decimal)'; style.setProperty('counter-increment', 'other 1'); }
    if (element === after && pseudo === '::before') style.content = 'counter(n)';
    return style;
  });
  try {
    const snapshot = snapshotWorkflowCounters(scene);
    expect(snapshot.get(prior, '::after')).toBeUndefined();
    expect(snapshot.get(row, '::before')).toBe('Mục "A" 11 + 5'); expect(snapshot.get(nested, '::before')).toBe('11.3');
    expect(snapshot.get(row, '::after')).toBe('6'); expect(snapshot.get(after, '::before')).toBe('11');
  } finally { computed.mockRestore(); parent.remove(); }
});

it('rejects unsupported generated syntax and shadow context rather than producing a wrong number', () => {
  const scene = document.createElement('div'); document.body.append(scene);
  const original = window.getComputedStyle.bind(window);
  const computed = vi.spyOn(window, 'getComputedStyle').mockImplementation((element, pseudo) => {
    if (!pseudo) return original(element);
    const style = document.createElement('span').style; style.display = 'inline'; style.content = element === scene && pseudo === '::before' ? 'counter(n, decimal-leading-zero)' : 'none'; return style;
  });
  try { expect(() => snapshotWorkflowCounters(scene)).toThrow(/counter style requires a host resolver/i); }
  finally { computed.mockRestore(); scene.remove(); }
  const host = document.createElement('div'); document.body.append(host); const shadow = host.attachShadow({ mode: 'open' }); const nested = document.createElement('div'); shadow.append(nested);
  try { expect(() => snapshotWorkflowCounters(nested)).toThrow(/shadow counter scene requires its own resets/i); } finally { host.remove(); }
});

it('uses roman only when stylesheet inspection proves it has not been overridden', () => {
  const scene = document.createElement('div'); document.body.append(scene);
  const original = mutableComputedStyleOf(window.getComputedStyle.bind(window));
  const computed = vi.spyOn(window, 'getComputedStyle').mockImplementation((element, pseudo) => {
    if (!pseudo) { const style = original(element); if (element === scene) style.setProperty('counter-reset', 'n 6'); return style; }
    const style = document.createElement('span').style; style.display = 'inline'; style.content = element === scene && pseudo === '::before' ? 'counter(n, upper-roman)' : 'none'; return style;
  });
  const sheets = vi.spyOn(document, 'styleSheets', 'get');
  try {
    sheets.mockReturnValue([] as unknown as StyleSheetList);
    expect(snapshotWorkflowCounters(scene).get(scene, '::before')).toBe('VI');
    sheets.mockReturnValue([{ cssRules: [{ cssText: '@media screen {}', cssRules: [{ cssText: '@counter-style upper-roman { system: fixed; symbols: "R"; }' }] }] }] as unknown as StyleSheetList);
    expect(() => snapshotWorkflowCounters(scene)).toThrow(/host resolver/i);
    const inaccessible = { get cssRules() { throw new Error('SecurityError'); } };
    sheets.mockReturnValue([inaccessible] as unknown as StyleSheetList);
    expect(() => snapshotWorkflowCounters(scene)).toThrow(/host resolver/i);
    sheets.mockReturnValue([{ cssRules: [{ type: 3, cssText: '@import url(x);', styleSheet: inaccessible }] }] as unknown as StyleSheetList);
    expect(() => snapshotWorkflowCounters(scene)).toThrow(/host resolver/i);
    const adoptedDescriptor = Object.getOwnPropertyDescriptor(document, 'adoptedStyleSheets');
    try {
      Object.defineProperty(document, 'adoptedStyleSheets', { configurable: true, value: [{ cssRules: [{ cssText: '@counter-style upper-roman { system: fixed; symbols: "R"; }' }] }] });
      sheets.mockReturnValue([] as unknown as StyleSheetList);
      expect(() => snapshotWorkflowCounters(scene)).toThrow(/host resolver/i);
    } finally { if (adoptedDescriptor) Object.defineProperty(document, 'adoptedStyleSheets', adoptedDescriptor); else Reflect.deleteProperty(document, 'adoptedStyleSheets'); }
  } finally { sheets.mockRestore(); computed.mockRestore(); scene.remove(); }
});

it.each(['hidden', 'auto'])('does not infer counters through content-visibility:%s', mode => {
  const scene = document.createElement('div'); const skipped = document.createElement('div'); scene.append(skipped); document.body.append(scene);
  const original = mutableComputedStyleOf(window.getComputedStyle.bind(window));
  const computed = vi.spyOn(window, 'getComputedStyle').mockImplementation((element, pseudo) => {
    if (!pseudo) { const style = original(element); if (element === skipped) style.setProperty('content-visibility', mode); return style; }
    const style = document.createElement('span').style; style.display = 'inline'; style.content = 'none'; return style;
  });
  try { expect(() => snapshotWorkflowCounters(scene)).toThrow(/content-visibility/i); }
  finally { computed.mockRestore(); scene.remove(); }
});

it('resolves only scene-reset decimal counters in a shadow tree', () => {
  const host = document.createElement('div'); document.body.append(host); const shadow = host.attachShadow({ mode: 'open' });
  const scene = document.createElement('section'); const hidden = document.createElement('div'); const row = document.createElement('div'); const nested = document.createElement('span'); row.append(nested); scene.append(hidden, row); shadow.append(scene);
  const original = mutableComputedStyleOf(window.getComputedStyle.bind(window)); let useCounters = false; let external = false;
  const computed = vi.spyOn(window, 'getComputedStyle').mockImplementation((element, pseudo) => {
    if (!pseudo) { const style = original(element); if (element === host && external) style.setProperty('counter-reset', 'n 100'); if (element === scene) style.setProperty('counter-reset', 'n 5'); if (element === nested) style.setProperty('counter-reset', 'n 2'); return style; }
    const style = document.createElement('span').style; style.display = 'inline'; style.visibility = 'visible'; style.content = 'none';
    if (element === hidden && pseudo === '::before') { style.visibility = 'hidden'; style.content = '""'; style.setProperty('counter-increment', 'n 2'); }
    if (element === row && pseudo === '::before') { style.content = '"Item " counter(n)'; style.setProperty('counter-increment', 'n 1'); }
    if (element === nested && pseudo === '::before') { style.content = useCounters ? 'counters(n, ".")' : 'counter(n)'; style.setProperty('counter-increment', 'n 1'); }
    return style;
  });
  try {
    const snapshot = snapshotWorkflowCounters(scene); expect(snapshot.get(row, '::before')).toBe('Item 8'); expect(snapshot.get(nested, '::before')).toBe('3');
    useCounters = true; expect(snapshotWorkflowCounters(scene).get(nested, '::before')).toBe('8.3');
    external = true; expect(() => snapshotWorkflowCounters(scene)).toThrow(/shadow counter dependency/i); external = false; useCounters = false;
    const slot = document.createElement('slot'); scene.append(slot); expect(() => snapshotWorkflowCounters(scene)).toThrow(/shadow or custom/i);
  } finally { computed.mockRestore(); host.remove(); }
});

it('resolves explicitly reset and incremented list-item scopes without guessing browser implicit numbering', () => {
  const scene = document.createElement('ol'); const first = document.createElement('li'); const second = document.createElement('li'); const third = document.createElement('li'); scene.append(first, second, third); document.body.append(scene);
  const original = mutableComputedStyleOf(window.getComputedStyle.bind(window)); let implicit = false;
  const computed = vi.spyOn(window, 'getComputedStyle').mockImplementation((element, pseudo) => {
    if (!pseudo) {
      const style = original(element);
      if (element === scene) style.setProperty('counter-reset', 'list-item 3');
      if ([first, second, third].includes(element as HTMLLIElement)) { style.display = 'list-item'; if (!(implicit && element === second)) style.setProperty('counter-increment', 'list-item 1'); if (element === second) style.setProperty('counter-set', 'list-item 9'); }
      return style;
    }
    const style = document.createElement('span').style; style.display = 'inline'; style.content = 'none';
    if (pseudo === '::before' && [first, second, third].includes(element as HTMLLIElement)) style.content = 'counter(list-item)';
    if (pseudo === '::after' && element === first) { style.content = '""'; style.visibility = 'hidden'; style.setProperty('counter-increment', 'list-item 2'); }
    return style;
  });
  try {
    const snapshot = snapshotWorkflowCounters(scene); expect([first, second, third].map(item => snapshot.get(item, '::before'))).toEqual(['4', '9', '10']);
    implicit = true; expect(() => snapshotWorkflowCounters(scene)).toThrow(/fully explicit counter scope/i);
  } finally { computed.mockRestore(); scene.remove(); }
});

it('rejects counters(list-item) when an outer scope used an implicit increment', () => {
  const outer = document.createElement('ol'); const item = document.createElement('li'); const inner = document.createElement('ol'); const nested = document.createElement('li'); inner.append(nested); item.append(inner); outer.append(item); document.body.append(outer);
  const original = mutableComputedStyleOf(window.getComputedStyle.bind(window)); let useAll = true;
  const computed = vi.spyOn(window, 'getComputedStyle').mockImplementation((element, pseudo) => {
    if (!pseudo) {
      const style = original(element);
      if (element === outer || element === inner) style.setProperty('counter-reset', 'list-item 0');
      if (element === item || element === nested) { style.display = 'list-item'; if (element === nested) style.setProperty('counter-increment', 'list-item 1'); }
      return style;
    }
    const style = document.createElement('span').style; style.display = 'inline'; style.content = pseudo === '::before' && element === nested ? useAll ? 'counters(list-item, ".")' : 'counter(list-item)' : 'none'; return style;
  });
  try { expect(() => snapshotWorkflowCounters(outer)).toThrow(/fully explicit/); useAll = false; expect(snapshotWorkflowCounters(outer).get(nested, '::before')).toBe('1'); }
  finally { computed.mockRestore(); outer.remove(); }
});
