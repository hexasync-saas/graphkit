import { resolveWorkflowCssImages } from './scene-css-resources.js';

interface Face { declarations: Array<[string, string, string]>; source: string; base: string; ambiguous?: boolean }

/** Capture loaded stylesheet faces synchronously before resource requests can yield. */
export function snapshotWorkflowFontFaces(doc: Document): { faces: Face[]; uncertain: boolean } {
  const view = doc.defaultView; const fonts = doc.fonts;
  if (!view || !fonts || typeof fonts.forEach !== 'function') return { faces: [], uncertain: true };
  const unquote = (value: string) => value.trim().replace(/^(['"])(.*)\1$/, '$2');
  const normalize = (value: string | undefined, fallback: string) => (value || fallback).trim().toLowerCase().replace(/\s+/g, ' ');
  const weight = (value: string | undefined) => normalize(value, 'normal').replace(/^normal$/, '400').replace(/^bold$/, '700');
  const signature = (family: string, w: string | undefined, style: string | undefined, stretch: string | undefined, range: string | undefined) => JSON.stringify([unquote(family), weight(w), normalize(style, 'normal'), normalize(stretch, 'normal'), normalize(range, 'u+0-10ffff').replace(/\s/g, '')]);
  const loaded = new Set<string>(); fonts.forEach(face => { if (face.status === 'loaded') loaded.add(signature(face.family, face.weight, face.style, face.stretch, face.unicodeRange)); });
  const candidates: Array<{ key: string; face: Face }> = []; let uncertain = false; const found = new Set<string>();
  const walk = (rules: CSSRuleList, base: string) => {
    for (const rule of rules) {
      if (rule.type === 5) {
        const face = rule as CSSFontFaceRule; const style = face.style;
        const key = signature(style.getPropertyValue('font-family'), style.getPropertyValue('font-weight'), style.getPropertyValue('font-style'), style.getPropertyValue('font-stretch'), style.getPropertyValue('unicode-range'));
        if (loaded.has(key)) { found.add(key); candidates.push({ key, face: { declarations: [...style].map(name => [name, style.getPropertyValue(name), style.getPropertyPriority(name)]), source: style.getPropertyValue('src'), base } }); }
      } else if (rule.type === 3) {
        const imported = rule as CSSImportRule;
        if (imported.media.length && !view.matchMedia(imported.media.mediaText).matches) continue;
        try { if (imported.styleSheet) walk(imported.styleSheet.cssRules, imported.styleSheet.href || base); else uncertain = true; } catch { uncertain = true; }
      } else if ('cssRules' in rule) {
        if (rule.type === 4 && !view.matchMedia((rule as CSSMediaRule).media.mediaText).matches) continue;
        if (rule.type === 12 && !view.CSS.supports((rule as CSSSupportsRule).conditionText)) continue;
        walk((rule as CSSGroupingRule).cssRules, base);
      }
    }
  };
  for (const sheet of [...doc.styleSheets, ...(doc.adoptedStyleSheets ?? [])]) {
    if (sheet.disabled || (sheet.media.length && !view.matchMedia(sheet.media.mediaText).matches)) continue;
    try { walk(sheet.cssRules, sheet.href || doc.baseURI); } catch { uncertain = true; }
  }
  if ([...loaded].some(key => !found.has(key))) uncertain = true;
  const counts = new Map<string, number>(); for (const candidate of candidates) counts.set(candidate.key, (counts.get(candidate.key) ?? 0) + 1);
  const faces = candidates.map(({ key, face }) => ({ ...face, ambiguous: counts.get(key)! > 1 }));
  return { faces, uncertain };
}

/** Split a computed font src list only at top-level commas. */
function splitFontSources(value: string): string[] {
  const sources: string[] = []; let start = 0; let depth = 0; let quote = '';
  for (let index = 0; index < value.length; index++) {
    const character = value[index]!;
    if (character === '\\') { if (++index >= value.length) throw new TypeError('Invalid font source escape.'); continue; }
    if (quote) { if (character === quote) quote = ''; continue; }
    if (character === '"' || character === "'") { quote = character; continue; }
    if (character === '/' && value[index + 1] === '*') { const end = value.indexOf('*/', index + 2); if (end < 0) throw new TypeError('Invalid font source comment.'); index = end + 1; continue; }
    if (character === '(') depth++;
    else if (character === ')') { if (--depth < 0) throw new TypeError('Invalid font source.'); }
    else if (character === ',' && depth === 0) { const source = value.slice(start, index).trim(); if (!source) throw new TypeError('Invalid font source.'); sources.push(source); start = index + 1; }
  }
  const last = value.slice(start).trim(); if (quote || depth || !last) throw new TypeError('Invalid font source.'); sources.push(last); return sources;
}

/** Embed loaded face URLs; report an unavailable source without hiding aborts. */
export async function embedWorkflowFontFaces(doc: Document, snapshot: ReturnType<typeof snapshotWorkflowFontFaces>, signal?: AbortSignal): Promise<{ css: string; fallback: boolean | null }> {
  let fallback = false; const cache = new Map<string, Promise<string>>();
  const read = async (url: string) => {
    signal?.throwIfAborted(); const parsed = new URL(url);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') throw new Error('Unsupported font URL.');
    const view = doc.defaultView; if (!view || typeof view.fetch !== 'function') throw new Error('Font fetching is unavailable in the scene window.');
    const response = await view.fetch(url, { signal }); if (!response.ok) throw new Error('Unable to fetch font.');
    const bytes = new Uint8Array(await response.arrayBuffer()); signal?.throwIfAborted();
    let binary = ''; for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return `data:application/octet-stream;base64,${doc.defaultView!.btoa(binary)}`;
  };
  const rules: string[] = [];
  for (const face of snapshot.faces) {
    try {
      const candidates = splitFontSources(face.source);
      const resolved = await Promise.all(candidates.map(async candidate => {
        try { return await resolveWorkflowCssImages(candidate, face.base, read, signal, cache, value => /^data:(?:font\/|application\/(?:octet-stream|font|x-font))/i.test(value)); }
        catch (error) { signal?.throwIfAborted(); return null; }
      }));
      signal?.throwIfAborted();
      const retained = resolved.filter((candidate): candidate is string => candidate !== null);
      if (!retained.length) { if (!face.ambiguous) fallback = true; continue; }
      // CSS preserves source order. A retained URL or local() may still be
      // unavailable to the rasterizer; success alone does not identify the face
      // actually selected by the browser, so the report remains unknown.
      const src = retained.join(', ');
      const declarations = face.declarations.map(([name, value, priority]) => `${name}: ${name === 'src' ? src : value}${priority ? ' !important' : ''};`).join(' ');
      rules.push(`@font-face { ${declarations} }`);
    } catch (error) { signal?.throwIfAborted(); if (!face.ambiguous) fallback = true; }
  }
  return { css: rules.join('\n'), fallback: fallback ? true : null };
}
