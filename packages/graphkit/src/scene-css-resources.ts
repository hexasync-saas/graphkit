/** Normalize the vendor shorthand using detached CSSOM parsing and inline cascade order. */
export function normalizeWorkflowVendorBorderImage(style: CSSStyleDeclaration, document: Document): void {
  const vendor = style.getPropertyValue('-webkit-border-image'); if (!vendor) return;
  const names = ['border-image-source', 'border-image-slice', 'border-image-width', 'border-image-outset', 'border-image-repeat'];
  const parsed = document.createElement('span').style; parsed.setProperty('border-image', vendor);
  if (names.some(name => !parsed.getPropertyValue(name))) throw new Error('Cannot preserve an unresolved vendor border-image shorthand in the workflow scene.');
  const winners = new Map<string, { value: string; priority: string }>();
  const consider = (name: string, value: string, priority: string) => {
    const previous = winners.get(name);
    if (!previous || previous.priority !== 'important' || priority === 'important') winners.set(name, { value, priority });
  };
  for (const name of Array.from(style)) {
    if (name === '-webkit-border-image') for (const property of names) consider(property, parsed.getPropertyValue(property), style.getPropertyPriority(name));
    else if (names.includes(name)) consider(name, style.getPropertyValue(name), style.getPropertyPriority(name));
  }
  style.removeProperty('-webkit-border-image');
  for (const name of names) { const entry = winners.get(name); if (entry) style.setProperty(name, entry.value, entry.priority); }
}

export function isWorkflowImageDataUrl(value: unknown): value is string {
  return typeof value === 'string' && /^data:image\/[a-z0-9.+-]+(?:;[^,]*)?,.+$/i.test(value) && !/[\u0000-\u001f\u007f]/.test(value);
}

/** Detect a CSS @import token outside strings and comments. */
export function hasWorkflowCssImport(value: string): boolean {
  let quote = '';
  const identifier = /(?:[-_a-zA-Z0-9\u0080-\uffff]|\\(?:[0-9a-fA-F]{1,6}(?:\r\n|[\t\n\f\r ])?|[^\r\n\f]))+/gy;
  const decodeIdentifier = (token: string) => token.replace(/\\([0-9a-fA-F]{1,6})(?:\r\n|[\t\n\f\r ])?|\\([^\r\n\f])/g, (_match, hex: string | undefined, char: string | undefined) => {
    if (!hex) return char ?? '';
    const code = parseInt(hex, 16);
    return String.fromCodePoint(code === 0 || code > 0x10ffff || (code >= 0xd800 && code <= 0xdfff) ? 0xfffd : code);
  });
  // Only six decoded characters can match "import". Avoid scanning the rest
  // of a long identifier at every @; the continuation check rejects longer names.
  const matchesImport = (at: number): boolean => {
    let cursor = at + 1;
    for (const expected of 'import') {
      let character = value[cursor];
      if (character === '\\') {
        cursor++;
        const start = cursor;
        while (cursor - start < 6 && /[0-9a-f]/i.test(value[cursor] ?? '')) cursor++;
        if (cursor > start) {
          const code = parseInt(value.slice(start, cursor), 16);
          character = String.fromCodePoint(Math.min(code || 0xfffd, 0x10ffff));
          if (value[cursor] === '\r' && value[cursor + 1] === '\n') cursor += 2;
          else if (/[\t\n\f\r ]/.test(value[cursor] ?? '')) cursor++;
        } else {
          character = value[cursor];
          if (character === undefined || /[\r\n\f]/.test(character)) return false;
          cursor++;
        }
      } else {
        if (character === undefined || !/[\w-]/.test(character)) return false;
        cursor++;
      }
      if (character.toLowerCase() !== expected) return false;
    }
    const next = value[cursor];
    if (next !== undefined && /[\w\-\u0000\u0080-\uffff]/.test(next)) return false;
    return !(next === '\\' && value[cursor + 1] !== undefined && !/[\r\n\f]/.test(value[cursor + 1]!));
  };
  for (let i = 0; i < value.length; i++) {
    const c = value[i]!;
    if (quote) {
      if (c === '\\') { if (value[i + 1] === '\r' && value[i + 2] === '\n') i += 2; else i++; }
      else if (c === quote || c === '\r' || c === '\n' || c === '\f') quote = '';
      continue;
    }
    if (c === '"' || c === "'") { quote = c; continue; }
    if (c === '/' && value[i + 1] === '*') { const end = value.indexOf('*/', i + 2); if (end < 0) return false; i = end + 1; continue; }
    if (c === '@') {
      if (matchesImport(i)) return true;
    }
    identifier.lastIndex = i;
    const token = identifier.exec(value);
    if (token) {
      let end = identifier.lastIndex;
      if (value[i - 1] !== '@' && value[i - 1] !== '#' && decodeIdentifier(token[0]).toLowerCase() === 'url' && value[end] === '(') {
        let content = end + 1;
        while (/[\t\n\f\r ]/.test(value[content] ?? '')) content++;
        if (value[content] !== '"' && value[content] !== "'") {
          // Unquoted URL and bad-URL remnants consume through an unescaped ')';
          // comment and quote characters within them do not start CSS comments or strings.
          end = content;
          while (end < value.length && value[end] !== ')') {
            if (value[end] === '\\' && value[end + 1] !== undefined && !/[\r\n\f]/.test(value[end + 1]!)) {
              end++;
              const start = end;
              while (end - start < 6 && /[0-9a-f]/i.test(value[end] ?? '')) end++;
              if (end === start) end++;
              else if (value[end] === '\r' && value[end + 1] === '\n') end += 2;
              else if (/[\t\n\f\r ]/.test(value[end] ?? '')) end++;
            } else end++;
          }
          if (end < value.length) end++;
        }
      }
      i = end - 1;
    }
  }
  return false;
}

/** Resolve CSS `url()` tokens without fetching. Input is a browser-computed CSS value. */
export async function resolveWorkflowCssImages(value: string, base: string, resolveImage?: (url: string, signal?: AbortSignal) => Promise<string>, signal?: AbortSignal, cache = new Map<string, Promise<string>>(), validateDataUrl: (value: string) => boolean = isWorkflowImageDataUrl, verifyInlineImages = false): Promise<string> {
  const pieces: (string | Promise<string>)[] = []; let cursor = 0; let i = 0;
  const skipString = (quote: string) => { i++; while (i < value.length) { const c = value[i++]!; if (c === '\\') { if (i < value.length) i++; } else if (c === quote) return; } throw new TypeError('Invalid CSS string.'); };
  const decode = (raw: string): string => raw.replace(/\\([0-9a-fA-F]{1,6})(?:\r\n|[\t\n\f\r ])?|\\([^\r\n\f])/g, (_match, hex: string | undefined, char: string | undefined) => {
    if (!hex) return char ?? '';
    const code = parseInt(hex, 16);
    return String.fromCodePoint(code === 0 || code > 0x10ffff || (code >= 0xd800 && code <= 0xdfff) ? 0xfffd : code);
  });
  // CSS function names can use escapes, e.g. u\\72l(...). Consume whole identifiers
  // so text such as my-url(...) is not mistaken for the URL function.
  const identifier = /(?:[-_a-zA-Z0-9\u0080-\uffff]|\\(?:[0-9a-fA-F]{1,6}(?:\r\n|[\t\n\f\r ])?|[^\r\n\f]))+/gy;
  const functions: { imageSet: boolean; candidate: boolean }[] = [];
  const appendReference = (start: number, end: number, raw: string) => {
    const reference = decode(raw); if (!reference || /[\u0000-\u001f\u007f]/.test(reference)) throw new TypeError('Invalid CSS URL.');
    if (reference.startsWith('#')) {
      if (verifyInlineImages) throw new Error('Cannot verify a fragment CSS content image in the source document.');
      return;
    }
    if (reference.toLowerCase().startsWith('data:') && !verifyInlineImages) return;
    if (!resolveImage) throw new Error('Cannot embed a CSS image in the workflow scene.');
    const parsed = new URL(reference, base); if (['javascript:', 'vbscript:'].includes(parsed.protocol)) throw new TypeError('Invalid CSS image URL.');
    const url = parsed.href; let pending = cache.get(url);
    if (!pending) {
      const request = Promise.resolve().then(() => { signal?.throwIfAborted(); return resolveImage(url, signal); });
      pending = signal ? new Promise<string>((resolve, reject) => {
        const abort = () => { signal.removeEventListener('abort', abort); reject(signal.reason); };
        signal.addEventListener('abort', abort, { once: true }); if (signal.aborted) abort();
        request.then(resolve, reject).finally(() => signal.removeEventListener('abort', abort));
      }) : request;
      cache.set(url, pending);
    }
    pieces.push(value.slice(cursor, start), pending.then(data => {
      if (!validateDataUrl(data)) throw new Error('Image resolver did not return an image data URL.');
      return `url(${JSON.stringify(data)})`;
    })); cursor = end;
  };
  while (i < value.length) {
    const c = value[i]!;
    const current = functions.at(-1);
    if (c === '"' || c === "'") {
      const start = i; skipString(c);
      if (current?.imageSet && current.candidate) appendReference(start, i, value.slice(start + 1, i - 1).replace(/\\(?:\r\n|[\r\n\f])/g, ''));
      if (current) current.candidate = false;
      continue;
    }
    if (c === '/' && value[i + 1] === '*') { const end = value.indexOf('*/', i + 2); if (end < 0) throw new TypeError('Invalid CSS comment.'); i = end + 2; continue; }
    identifier.lastIndex = i;
    const token = identifier.exec(value);
    if (!token) {
      if (c === '(') { if (current) current.candidate = false; functions.push({ imageSet: false, candidate: false }); }
      else if (c === ')') functions.pop();
      else if (c === ',' && current?.imageSet) current.candidate = true;
      else if (!/\s/.test(c) && current) current.candidate = false;
      i++; continue;
    }
    const start = i; i = identifier.lastIndex;
    const name = decode(token[0]).toLowerCase();
    if (current) current.candidate = false;
    if (name !== 'url' || value[i] !== '(' || (start > 0 && (value[start - 1] === '@' || value[start - 1] === '#'))) {
      if (value[i] === '(') { functions.push({ imageSet: name === 'image-set' || name === '-webkit-image-set', candidate: true }); i++; }
      continue;
    }
    i++; while (/\s/.test(value[i] ?? '')) i++;
    let raw = '';
    if (value[i] === '"' || value[i] === "'") {
      const quote = value[i++]!; let closed = false;
      while (i < value.length) { const ch = value[i++]!; if (ch === quote) { closed = true; break; } if (ch === '\\' && i < value.length) raw += ch + value[i++]!; else raw += ch; }
      if (!closed) throw new TypeError('Invalid CSS URL.'); while (/\s/.test(value[i] ?? '')) i++;
    } else {
      while (i < value.length && value[i] !== ')') { const ch = value[i++]!; if (ch === '\\' && i < value.length) raw += ch + value[i++]!; else raw += ch; } raw = raw.trim();
    }
    if (value[i] !== ')') throw new TypeError('Invalid CSS URL.'); i++;
    appendReference(start, i, raw);
  }
  pieces.push(value.slice(cursor)); return (await Promise.all(pieces)).join('');
}
