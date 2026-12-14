/** A deliberately narrow CSS counter snapshot. Unsupported CSS uses the host resolver. */
export interface WorkflowCounterSnapshot { get(element: Element, pseudo: '::before' | '::after'): string | undefined; usesListItem(element: Element, pseudo: '::before' | '::after'): boolean }
type Counter = { value: number; explicitListScope?: boolean };
type Frame = { owned: Map<string, Counter> };
const frame = (): Frame => ({ owned: new Map() });

export function snapshotWorkflowCounters(scene: HTMLElement, signal?: AbortSignal): WorkflowCounterSnapshot {
  const doc = scene.ownerDocument; const view = doc.defaultView;
  if (!view || !scene.isConnected) throw new Error('Counter context is disconnected.');
  const root = scene.getRootNode(); const isolated = root !== doc;
  if (isolated && (root.nodeType !== 11 || !('host' in root) || !(root as ShadowRoot).host.isConnected)) throw new Error('Counter context outside a document or shadow root is unsupported.');
  // A scene-owned reset makes counter(name) independent of earlier outer scopes.
  // counters(name, separator) is excluded below because it exposes those scopes.
  const ownResets = new Set<string>();
  if (isolated) {
    const style = view.getComputedStyle(scene); const value = style.getPropertyValue('counter-reset');
    if (style.display === 'contents' || !value || value === 'none') throw new Error('Shadow counter scene requires its own resets.');
    const tokens = value.trim().split(/\s+/);
    for (let index = 0; index < tokens.length;) {
      const name = tokens[index++]!;
      if (!/^[A-Za-z_][A-Za-z0-9_-]*$/.test(name) || name === 'list-item') throw new Error('Unsupported shadow counter reset.');
      ownResets.add(name); if (tokens[index] && /^-?\d+$/.test(tokens[index]!)) index++;
    }
  }
  let isolatedOuterEmpty: boolean | undefined;
  const hasNoOuterCounterContext = () => {
    if (isolatedOuterEmpty !== undefined) return isolatedOuterEmpty;
    isolatedOuterEmpty = false;
    const shadow = root as ShadowRoot; const host = shadow.host;
    // Closed shadow roots on arbitrary preceding siblings cannot be inspected.
    // Restrict this proof to an uncomplicated, directly mounted shadow scene.
    if (!doc.body || host.parentElement !== doc.body || scene.parentNode !== shadow || host.children.length) return false;
    const inertPrefix = (element: Element) => {
      for (let item = element.previousElementSibling; item; item = item.previousElementSibling) {
        if (!['style', 'script', 'link', 'meta'].includes(item.localName) || view.getComputedStyle(item).display !== 'none') return false;
      }
      return true;
    };
    if (!inertPrefix(host) || !inertPrefix(scene)) return false;
    const noOperations = (style: CSSStyleDeclaration) => ['counter-reset', 'counter-increment', 'counter-set'].every(property => { const value = style.getPropertyValue(property); return !value || value === 'none'; });
    const safeLiteral = (content: string) => !content || content === 'normal' || content === 'none' || /^"(?:[^"\\]|\\.)*"$/.test(content);
    for (const element of [doc.documentElement, doc.body, host]) {
      const style = view.getComputedStyle(element);
      if (element.localName.includes('-') || element.hasAttribute('is') || style.display === 'none' || style.display === 'contents' || style.display.split(/\s+/).includes('list-item') || ['hidden', 'auto'].includes(style.getPropertyValue('content-visibility')) || !noOperations(style) || !safeLiteral(style.getPropertyValue('content'))) return false;
      for (const pseudo of ['::before', '::after']) {
        const computed = view.getComputedStyle(element, pseudo); const content = computed.getPropertyValue('content');
        if (!content || content === 'none' || content === 'normal' || computed.display === 'none') continue;
        if (computed.display.split(/\s+/).includes('list-item') || !noOperations(computed) || !safeLiteral(content)) return false;
      }
    }
    isolatedOuterEmpty = true; return true;
  };
  const ancestors = new Set<Element>();
  for (let parent = scene.parentElement; parent; parent = parent.parentElement) ancestors.add(parent);
  const values = new WeakMap<Element, Partial<Record<'::before' | '::after', string>>>();
  const listCounterValues = new WeakMap<Element, Set<'::before' | '::after'>>();
  const counters = new Map<string, Counter[]>();
  const instantiate = (owner: Frame, name: string, value: number, explicitListScope = false) => {
    let stack = counters.get(name); if (!stack) { stack = []; counters.set(name, stack); }
    const previous = owner.owned.get(name);
    if (previous) { if (stack.at(-1) !== previous) throw new Error('Unsupported counter scope.'); stack.pop(); }
    const entry: Counter = { value, ...(name === 'list-item' ? { explicitListScope } : {}) }; stack.push(entry); owner.owned.set(name, entry); return entry;
  };
  const release = (owner: Frame) => {
    for (const [name, value] of owner.owned) {
      const stack = counters.get(name); if (!stack || stack.at(-1) !== value) throw new Error('Unsupported counter scope.');
      stack.pop(); if (!stack.length) counters.delete(name);
    }
  };
  const withinRange = (value: number) => Number.isSafeInteger(value) && value >= -2147483648 && value <= 2147483647;
  let romanStylesUnchanged: boolean | undefined;
  const canUseRoman = () => {
    if (romanStylesUnchanged !== undefined) return romanStylesUnchanged;
    romanStylesUnchanged = false;
    // A not-yet-loaded sheet or an inaccessible import could define a counter
    // style; never infer the built-in appearance from incomplete CSSOM.
    for (const link of doc.querySelectorAll<HTMLLinkElement>('link[rel]')) if (link.rel.toLowerCase().split(/\s+/).includes('stylesheet') && !link.disabled && !link.sheet) return false;
    const sheets: CSSStyleSheet[] = [...Array.from(doc.styleSheets) as CSSStyleSheet[], ...Array.from(doc.adoptedStyleSheets ?? [])];
    const seenSheets = new Set<CSSStyleSheet>(); const rules: CSSRule[] = [];
    try {
      while (sheets.length || rules.length) {
        if (sheets.length) {
          const sheet = sheets.pop()!; if (seenSheets.has(sheet)) continue; seenSheets.add(sheet);
          for (const rule of Array.from(sheet.cssRules)) rules.push(rule); continue;
        }
        const rule = rules.pop()!; const text = rule.cssText.trim();
        if (/^@counter-style\b/i.test(text)) {
          const match = text.match(/^@counter-style\s+([^\s{]+)/i);
          if (!match || /\\/.test(match[1]!)) return false;
          if (['upper-roman', 'lower-roman'].includes(match[1]!.toLowerCase())) return false;
        }
        if (rule.type === 3) { const imported = (rule as CSSImportRule).styleSheet; if (!imported) return false; sheets.push(imported); }
        const nested = (rule as CSSGroupingRule).cssRules;
        if (nested) for (const child of Array.from(nested)) rules.push(child);
      }
    } catch { return false; }
    romanStylesUnchanged = true; return true;
  };
  const apply = (style: CSSStyleDeclaration, owner: Frame) => {
    for (const [property, initial] of [['counter-reset', 0], ['counter-increment', 1], ['counter-set', 0]] as const) {
      const value = style.getPropertyValue(property); if (!value || value === 'none') continue;
      const tokens = value.trim().split(/\s+/); const operations: [string, number, boolean][] = [];
      for (let index = 0; index < tokens.length;) {
        const name = tokens[index++]!;
        if (!/^[A-Za-z_][A-Za-z0-9_-]*$/.test(name)) throw new Error('Unsupported CSS counter name.');
        const token = tokens[index]; const explicitNumber = token !== undefined && /^-?\d+$/.test(token); const number = explicitNumber ? Number(tokens[index++]) : initial;
        if (!withinRange(number)) throw new Error('Unsupported CSS counter value.');
        operations.push([name, number, explicitNumber]);
      }
      if (property === 'counter-reset') { const resets = new Map(operations.map(([name, number, explicit]) => [name, { number, explicit }])); for (const [name, reset] of resets) instantiate(owner, name, reset.number, reset.explicit); continue; }
      for (const [name, number] of operations) {
        const entry = counters.get(name)?.at(-1) ?? instantiate(owner, name, 0);
        entry.value = property === 'counter-increment' ? entry.value + number : number;
        if (!withinRange(entry.value)) throw new Error('Unsupported CSS counter value.');
      }
    }
  };
  const format = (value: number, style = 'decimal') => {
    if (style === 'decimal') return String(value);
    if (isolated) throw new Error('Shadow counter style requires a host resolver.');
    if (!['upper-roman', 'lower-roman'].includes(style) || value < 1 || value > 3999 || !canUseRoman()) throw new Error('CSS counter style requires a host resolver.');
    let remaining = value; let text = '';
    for (const [unit, glyph] of [[1000, 'M'], [900, 'CM'], [500, 'D'], [400, 'CD'], [100, 'C'], [90, 'XC'], [50, 'L'], [40, 'XL'], [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']] as const) while (remaining >= unit) { remaining -= unit; text += glyph; }
    return style === 'lower-roman' ? text.toLowerCase() : text;
  };
  const resolveContent = (content: string, owner: Frame): { text: string; hasCounter: boolean; hasListItem: boolean } => {
    let index = 0; const parts: string[] = []; let hasCounter = false; let hasListItem = false;
    const hexToken = /[0-9a-fA-F]{1,6}/y; const identifierToken = /[A-Za-z_][A-Za-z0-9_-]*/y;
    const whitespace = () => { while (/[\t\n\f\r ]/.test(content[index] ?? '') && index < content.length) index++; };
    const literal = () => {
      const quote = content[index++]; if (quote !== '"' && quote !== "'") throw new Error('Unsupported CSS counter string.');
      const value: string[] = [];
      while (index < content.length) {
        const char = content[index++]!; if (char === quote) return value.join('');
        if (char === '\n' || char === '\r' || char === '\f' || char === '\0') throw new Error('Invalid CSS counter string.');
        if (char !== '\\') { value.push(char); continue; }
        if (index >= content.length) throw new Error('Invalid CSS counter escape.');
        const next = content[index]!;
        if (next === '\n' || next === '\f') { index++; continue; }
        if (next === '\r') { index++; if (content[index] === '\n') index++; continue; }
        hexToken.lastIndex = index; const hex = hexToken.exec(content)?.[0];
        if (hex) {
          let code = parseInt(hex, 16); index += hex.length;
          if (/[\t\n\f\r ]/.test(content[index] ?? '') && index < content.length) { const space = content[index++]; if (space === '\r' && content[index] === '\n') index++; }
          if (code === 0 || code > 0x10ffff || (code >= 0xd800 && code <= 0xdfff)) code = 0xfffd;
          value.push(String.fromCodePoint(code));
        } else value.push(content[index++]!);
      }
      throw new Error('Unterminated CSS counter string.');
    };
    const identifier = () => { identifierToken.lastIndex = index; const match = identifierToken.exec(content)?.[0]; if (!match) throw new Error('Unsupported CSS counter identifier.'); index += match.length; return match; };
    while (index < content.length) {
      whitespace(); if (index >= content.length) break;
      if (content[index] === '"' || content[index] === "'") { parts.push(literal()); continue; }
      const functionName = identifier().toLowerCase();
      if ((functionName !== 'counter' && functionName !== 'counters') || content[index++] !== '(') throw new Error('Unsupported generated content in counter context.');
      whitespace(); const key = identifier();
      if (isolated && (!ownResets.has(key) || (functionName === 'counters' && !hasNoOuterCounterContext()))) throw new Error('Shadow counter dependency requires a host resolver.');
      if (key === 'list-item') { hasListItem = true; const scopes = counters.get(key); if (!scopes?.length || (functionName === 'counters' ? scopes.some(scope => !scope.explicitListScope) : !scopes.at(-1)?.explicitListScope)) throw new Error('List counter values require a fully explicit counter scope.'); } whitespace();
      let separator = ''; let counterStyle = 'decimal';
      if (functionName === 'counters') { if (content[index++] !== ',') throw new Error('Invalid counters separator.'); whitespace(); separator = literal(); whitespace(); }
      if (content[index] === ',') { index++; whitespace(); counterStyle = identifier().toLowerCase(); whitespace(); }
      if (content[index++] !== ')') throw new Error('Unsupported CSS counter content.');
      let stack = counters.get(key); if (!stack?.length) { instantiate(owner, key, 0); stack = counters.get(key)!; }
      parts.push(functionName === 'counter' ? format(stack.at(-1)!.value, counterStyle) : stack.map(item => format(item.value, counterStyle)).join(separator));
      hasCounter = true;
    }
    return { text: parts.join(''), hasCounter, hasListItem };
  };
  const pseudo = (element: Element, name: '::before' | '::after', owner: Frame) => {
    const style = view.getComputedStyle(element, name); const content = style.getPropertyValue('content');
    if (!content || content === 'none' || content === 'normal' || style.display === 'none') return;
    if (style.display.split(/\s+/).includes('list-item')) throw new Error('Generated list marker context is unsupported.');
    // visibility:hidden still generates a box and changes counters.
    apply(style, owner);
    const resolved = resolveContent(content, owner); if (!resolved.hasCounter) return;
    let entry = values.get(element); if (!entry) { entry = {}; values.set(element, entry); } entry[name] = resolved.text;
    if (resolved.hasListItem) { let names = listCounterValues.get(element); if (!names) { names = new Set(); listCounterValues.set(element, names); } names.add(name); }
  };
  type WorkItem = { type: 'enter'; element: Element; owner: Frame; deep: boolean } | { type: 'after'; element: Element; owner: Frame } | { type: 'release'; owner: Frame };
  const work: WorkItem[] = [{ type: 'enter', element: isolated ? scene : doc.documentElement, owner: frame(), deep: isolated }];
  while (work.length) {
    signal?.throwIfAborted();
    const item = work.pop()!;
    if (item.type === 'release') { release(item.owner); continue; }
    if (item.type === 'after') { pseudo(item.element, '::after', item.owner); continue; }
    const { element, owner, deep } = item;
    if (element.shadowRoot || element.localName === 'slot' || element.localName.includes('-') || element.hasAttribute('is')) throw new Error('Shadow or custom-element counter context is unsupported.');
    const style = view.getComputedStyle(element); if (style.display === 'none') continue;
    // A skipped content-visibility subtree can have different counter behavior
    // from an ordinary visibility:hidden or opacity:0 subtree. Whether auto is
    // skipped depends on rendering state, which CSSOM alone does not expose here.
    const contentVisibility = style.getPropertyValue('content-visibility');
    if (contentVisibility === 'hidden' || contentVisibility === 'auto') throw new Error('Skipped content-visibility counter context is unsupported.');
    apply(style, owner);
    if (style.display.split(/\s+/).includes('list-item')) {
      // CSS supplies an implicit list-item increment not exposed by computed
      // style. Do not infer it across runtimes; mark the active scope unsafe.
      const incrementTokens = style.getPropertyValue('counter-increment').trim().split(/\s+/);
      if (!incrementTokens.includes('list-item')) {
        const active = counters.get('list-item')?.at(-1) ?? instantiate(owner, 'list-item', 0);
        active.explicitListScope = false;
      }
      const marker = view.getComputedStyle(element, '::marker');
      const markerContent = marker.getPropertyValue('content');
      if (['counter-reset', 'counter-increment', 'counter-set'].some(property => { const value = marker.getPropertyValue(property); return !!value && value !== 'none'; }) || (markerContent && markerContent !== 'normal' && markerContent !== 'none' && !/^"(?:[^"\\]|\\.)*"$/.test(markerContent))) throw new Error('Marker counter context is unsupported.');
    }
    const children = frame(); pseudo(element, '::before', children);
    work.push({ type: 'release', owner: children }, { type: 'after', element, owner: children });
    const selected: Element[] = [];
    for (const child of element.children) { selected.push(child); if (!deep && (child === scene || ancestors.has(child))) break; }
    for (let index = selected.length - 1; index >= 0; index--) { const child = selected[index]!; work.push({ type: 'enter', element: child, owner: children, deep: deep || child === scene }); }
  }
  return { get: (element, name) => values.get(element)?.[name], usesListItem: (element, name) => listCounterValues.get(element)?.has(name) ?? false };
}
