/** Conservative author-CSS analysis for declarative SVG use definitions. */
export interface WorkflowSvgUseCssSnapshot {
  readonly matched: ReadonlySet<Element>;
  unchanged(): boolean;
}

/** Browser selector matching can cost O(D × R); this batches selectors, not definitions. */
export function snapshotWorkflowSvgUseCss(tree: Document | ShadowRoot): WorkflowSvgUseCssSnapshot | undefined {
  const doc = tree.nodeType === 9 ? tree as Document : tree.ownerDocument; if (!doc) return undefined; const view = doc.defaultView;
  if (!view) return undefined;
  const shadow = tree.nodeType === 11 ? tree as ShadowRoot : undefined;
  if (shadow && !shadow.styleSheets) return undefined;
  const pending = (root: ParentNode) => [...root.querySelectorAll<HTMLLinkElement>('link[rel~="stylesheet" i]')].some(link => !link.disabled && !link.sheet);
  if (pending(doc) || (shadow && pending(shadow))) return undefined;
  const ids = new Set<string>(); const classes = new Set<string>(); const attributes = new Set<string>(); const tags = new Set<string>();
  for (const element of tree.querySelectorAll('*')) {
    if (element.namespaceURI !== 'http://www.w3.org/2000/svg') continue;
    tags.add(element.localName.toLowerCase()); if (element.id) ids.add(element.id); for (const name of element.classList) classes.add(name); for (const attribute of element.attributes) attributes.add(attribute.name);
  }
  const selectors: string[] = []; const sheetsSeen = new Set<CSSStyleSheet>(); const fingerprint: unknown[] = [];
  const sheetList = () => [...doc.styleSheets, ...(doc.adoptedStyleSheets ?? []), ...(shadow ? [...shadow.styleSheets, ...(shadow.adoptedStyleSheets ?? [])] : [])] as CSSStyleSheet[];
  const branches = (text: string): string[] | undefined => {
    const result: string[] = []; let start = 0; let depth = 0; let brackets = 0; let quote = '';
    for (let i = 0; i < text.length; i++) { const c = text[i]!; if (c === '\\') return undefined; if (quote) { if (c === quote) quote = ''; continue; } if (c === '"' || c === "'") { quote = c; continue; } if (c === '[') brackets++; else if (c === ']') brackets--; else if (!brackets && c === '(') depth++; else if (!brackets && c === ')') depth--; else if (!brackets && !depth && c === ',') { result.push(text.slice(start, i).trim()); start = i + 1; } if (depth < 0 || brackets < 0) return undefined; }
    if (quote || depth || brackets) return undefined; result.push(text.slice(start).trim()); return result.every(Boolean) ? result : undefined;
  };
  const absentAnchor = (selector: string) => {
    const match = /^(?:\.([a-zA-Z_][\w-]*)|#([a-zA-Z_][\w-]*)|\[([a-zA-Z_][\w-]*)(?:\s*(?:[~|^$*]?=)[^\]]+)?\]|([a-zA-Z_][\w-]*))/.exec(selector.trim());
    return !!match && (match[1] ? !classes.has(match[1]) : match[2] ? !ids.has(match[2]) : match[3] ? !attributes.has(match[3]) : !tags.has(match[4]!.toLowerCase()));
  };
  const positiveSelector = (selector: string) => {
    let quote = ''; let brackets = 0; let depth = 0;
    for (let i = 0; i < selector.length; i++) { const c = selector[i]!; if (c === '\\') return false; if (quote) { if (c === quote) quote = ''; continue; } if (c === '"' || c === "'") { quote = c; continue; } if (c === '[') { brackets++; continue; } if (c === ']') { if (--brackets < 0) return false; continue; } if (brackets) continue; if (c === ':' ) { const match = /^:(?:is|where)\(/i.exec(selector.slice(i)); if (!match) return false; depth++; i += match[0].length - 1; continue; } if (c === ')') { if (--depth < 0) return false; continue; } if (c === '(' || c === '+' || c === '~' || c === '|' || c === '{' || c === '}') return false; }
    return !quote && !brackets && !depth;
  };
  const walk = (rules: CSSRuleList, collect: boolean): boolean => {
    for (const rule of rules) {
      if (collect) fingerprint.push(rule.cssText);
      if (rule.type === 1) {
        const item = rule as CSSStyleRule;
        if ('cssRules' in item && (item as CSSStyleRule & { cssRules: CSSRuleList }).cssRules.length) return false;
        if (!Array.from({ length: item.style.length }, (_, index) => item.style.item(index)).some(name => !name.startsWith('--') && name !== 'font-feature-settings')) continue;
        const pieces = branches(item.selectorText); if (!pieces) return false;
        for (let piece of pieces) {
          // ::before/::after rules affect the generated box, not the originating
          // SVG element. Only a content declaration can create such a box.
          const generated = /^(.*?)(?:::|:)(before|after)$/i.exec(piece);
          if (generated) { const content = item.style.getPropertyValue('content').trim(); if (!content || content === 'none' || content === 'normal') continue; piece = generated[1]!.trim() || '*'; }
          if (piece.includes('\\') || piece.includes('|')) return false;
          if (absentAnchor(piece)) continue; if (!positiveSelector(piece)) return false; if (collect) selectors.push(piece);
        }
      } else if (rule.type === 3) {
        const imported = (rule as CSSImportRule).styleSheet; if (!imported || !read(imported, collect)) return false;
      } else if (rule.type === 5) {
        continue; // @font-face cannot by itself select a definition.
      } else if (rule.type === 7) {
        // Animated content can generate a pseudo box even without a static content rule.
        const frames = (rule as CSSKeyframesRule).cssRules; if ([...frames].some(frame => { const style = (frame as CSSKeyframeRule).style; const content = style?.getPropertyValue('content').trim(); return !!content && content !== 'none' && content !== 'normal'; })) return false;
      } else if ('cssRules' in rule) {
        if (!/^@(media|supports|layer)\b/i.test(rule.cssText.trim())) return false;
        if (!walk((rule as CSSGroupingRule).cssRules, collect)) return false;
      } else return false;
    }
    return true;
  };
  const read = (sheet: CSSStyleSheet, collect: boolean): boolean => {
    if (sheetsSeen.has(sheet)) return true; sheetsSeen.add(sheet);
    try { if (collect) fingerprint.push(sheet, sheet.disabled, sheet.media.mediaText); return walk(sheet.cssRules, collect); } catch { return false; }
  };
  const list = sheetList(); for (const sheet of list) if (!read(sheet, true)) return undefined;
  const matched = new Set<Element>();
  if (selectors.length) { try { for (const element of tree.querySelectorAll(`:is(${selectors.join(',')})`)) matched.add(element); } catch { return undefined; } }
  const unchanged = () => {
    if (pending(doc) || (shadow && pending(shadow))) return false;
    const current = sheetList(); if (current.length !== list.length || current.some((sheet, index) => sheet !== list[index])) return false;
    const after: unknown[] = []; const seen = new Set<CSSStyleSheet>();
    const scanRules = (rules: CSSRuleList) => { for (const rule of rules) { after.push(rule.cssText); if (rule.type === 3) { const imported = (rule as CSSImportRule).styleSheet; if (!imported || !scan(imported)) return false; } else if (rule.type !== 5 && rule.type !== 7 && 'cssRules' in rule && !scanRules((rule as CSSGroupingRule).cssRules)) return false; } return true; };
    const scan = (sheet: CSSStyleSheet): boolean => { if (seen.has(sheet)) return true; seen.add(sheet); try { after.push(sheet, sheet.disabled, sheet.media.mediaText); return scanRules(sheet.cssRules); } catch { return false; } };
    return current.every(scan) && after.length === fingerprint.length && after.every((value, index) => value === fingerprint[index]);
  };
  return { matched, unchanged };
}
