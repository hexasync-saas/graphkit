// Deliberately exclude escapes and semicolons inside strings: interpreting those
// requires a full CSS tokenizer, while the browser's serialized rule remains intact.
function isSelfContainedCounterStyle(text: string): boolean {
  const match = /^@counter-style\s+[a-zA-Z_][\w-]*\s*\{([\s\S]*)\}$/i.exec(text);
  if (!match) return false;
  const symbol = '"[^"\\\\\\r\\n\\f;]*"';
  const patterns: Record<string, RegExp> = {
    system: /^(?:fixed(?:\s+[+-]?\d+)?|cyclic|numeric|alphabetic|symbolic)$/i,
    symbols: new RegExp(`^(?:${symbol}\\s*)+$`),
    negative: new RegExp(`^${symbol}(?:\\s+${symbol})?$`),
    prefix: new RegExp(`^${symbol}$`), suffix: new RegExp(`^${symbol}$`),
    pad: new RegExp(`^\\d+\\s+${symbol}$`),
    range: /^(?:auto|(?:[+-]?\d+|infinite)\s+(?:[+-]?\d+|infinite)(?:\s*,\s*(?:[+-]?\d+|infinite)\s+(?:[+-]?\d+|infinite))*)$/i,
    fallback: /^decimal$/i,
  };
  const seen = new Set<string>();
  for (const raw of match[1]!.split(';')) {
    const declaration = raw.trim(); if (!declaration) continue;
    const colon = declaration.indexOf(':'); if (colon < 1) return false;
    const name = declaration.slice(0, colon).trim().toLowerCase(); const value = declaration.slice(colon + 1).trim();
    if (seen.has(name) || !Object.hasOwn(patterns, name) || !patterns[name]!.test(value)) return false;
    seen.add(name);
  }
  return seen.has('system') && seen.has('symbols');
}

/** Capture self-contained marker counter styles, or fail if their cascade is uncertain. */
export function snapshotMarkerCounterStyles(scene: Element, names: ReadonlySet<string>, signal?: AbortSignal): Map<string, string> {
  const result = new Map<string, string>();
  if (!names.size) return result;
  const nameLookup = new Map<string, string>();
  for (const name of names) { const key = name.toLowerCase(); if (nameLookup.has(key) && nameLookup.get(key) !== name) throw new Error('Ambiguous list marker counter style.'); nameLookup.set(key, name); }
  const doc = scene.ownerDocument;
  const roots: (Document | ShadowRoot)[] = [];
  let root: Node = scene.getRootNode();
  while (root.nodeType === 11 && 'host' in root) {
    roots.push(root as ShadowRoot);
    root = (root as ShadowRoot).host.getRootNode();
  }
  if (root !== doc) throw new Error('Cannot determine list marker stylesheet scope.');
  roots.push(doc);
  const sheets: { sheet: CSSStyleSheet; unsupported: boolean; unknownCondition: boolean }[] = [];
  const addSheet = (sheet: CSSStyleSheet, unsupported = false, unknownCondition = false) => sheets.push({ sheet, unsupported, unknownCondition });
  for (const scope of roots) {
    for (const link of scope.querySelectorAll<HTMLLinkElement>('link[rel]')) {
      if (link.rel.toLowerCase().split(/\s+/).includes('stylesheet') && !link.disabled && !link.sheet) throw new Error('Cannot inspect list marker stylesheet.');
    }
    if (scope === doc) for (const sheet of Array.from(doc.styleSheets)) addSheet(sheet as CSSStyleSheet);
    else for (const element of scope.querySelectorAll<HTMLStyleElement | HTMLLinkElement>('style, link[rel]')) if (element.sheet) addSheet(element.sheet as CSSStyleSheet);
    for (const sheet of Array.from(scope.adoptedStyleSheets ?? [])) addSheet(sheet);
  }
  const seen = new Map<CSSStyleSheet, string>();
  for (const entry of sheets) {
    signal?.throwIfAborted();
    const { sheet } = entry;
    if (sheet.disabled) continue;
    const context = `${entry.unsupported}:${entry.unknownCondition}`;
    if (seen.has(sheet)) {
      if (seen.get(sheet) !== context) throw new Error('Cannot determine list marker stylesheet scope.');
      continue;
    }
    seen.set(sheet, context);
    const media = sheet.media?.mediaText;
    if (media && media !== 'all') {
      const matchMedia = doc.defaultView?.matchMedia;
      if (!matchMedia) throw new Error('Cannot determine list marker stylesheet media.');
      if (!matchMedia.call(doc.defaultView, media).matches) continue;
    }
    let rules: CSSRuleList;
    try { rules = sheet.cssRules; } catch (error) { throw new Error('Cannot inspect list marker stylesheet.', { cause: error }); }
    const pending: { rule: CSSRule; unsupported: boolean; unknownCondition: boolean }[] = Array.from(rules, rule => ({ rule, unsupported: entry.unsupported, unknownCondition: entry.unknownCondition }));
    while (pending.length) {
      signal?.throwIfAborted();
      const { rule, unsupported, unknownCondition } = pending.pop()!; const text = rule.cssText.trim();
      if (rule.type === 3) {
        const imported = rule as CSSImportRule & { layerName?: string | null; supportsText?: string | null };
        const media = imported.media?.mediaText; let active = true; let unknown = unknownCondition;
        if (media && media !== 'all') {
          const matchMedia = doc.defaultView?.matchMedia;
          if (!matchMedia) unknown = true;
          else active = matchMedia.call(doc.defaultView, media).matches;
        }
        if (active && imported.supportsText) {
          const supports = doc.defaultView?.CSS?.supports;
          if (!supports) unknown = true;
          else active = supports.call(doc.defaultView!.CSS, imported.supportsText);
        }
        if (active) {
          if (!imported.styleSheet) throw new Error('Cannot inspect imported list marker stylesheet.');
          // Older CSSOMs may not expose import layer/supports descriptors. In
          // that case accept only a plainly serialized URL and optional media.
          const plainImport = /^@import\s+(?:url\("[^"\\]*"\)|"[^"\\]*")(?:\s+(?:all|screen|print))?\s*;$/i.test(text);
          const uncertainDescriptors = (!('layerName' in imported) || !('supportsText' in imported)) && !plainImport;
          addSheet(imported.styleSheet, unsupported || imported.layerName != null, unknown || uncertainDescriptors);
        }
        continue;
      }
      if (/^@counter-style\b/i.test(text)) {
        const name = (rule as CSSRule & { name?: string }).name;
        if (!name || /\\/.test(name)) throw new Error('Cannot identify list marker counter style.');
        const selected = nameLookup.get(name.toLowerCase());
        if (!selected) continue;
        if (selected !== name || unsupported || unknownCondition || result.has(selected) || !isSelfContainedCounterStyle(text)) throw new Error('Cannot preserve list marker counter style.');
        result.set(selected, text);
      }
      const children = (rule as CSSGroupingRule).cssRules;
      if (children) {
        let active = true; let unknown = unknownCondition; let unhandled = unsupported;
        if (rule.type === 4) {
          const matchMedia = doc.defaultView?.matchMedia;
          if (!matchMedia) unknown = true;
          else active = matchMedia.call(doc.defaultView, (rule as CSSMediaRule).conditionText).matches;
        } else if (rule.type === 12) {
          const supports = doc.defaultView?.CSS?.supports;
          if (!supports) unknown = true;
          else active = supports.call(doc.defaultView!.CSS, (rule as CSSSupportsRule).conditionText);
        } else unhandled = true;
        if (active) for (const child of Array.from(children)) pending.push({ rule: child, unsupported: unhandled, unknownCondition: unknown });
      }
    }
  }
  return result;
}
