export type JsonValue = null | boolean | number | string | readonly JsonValue[] | { readonly [key: string]: JsonValue };
interface Property { key: string; keyStart: number; value: SyntaxNode; comma: number | null }
interface SyntaxNode { start: number; end: number; value: JsonValue; properties?: Property[] }

class InvalidJson extends Error {}
/** Full parser with source spans. Duplicate keys are rejected at every nesting level. */
class Parser {
  private position = 0;
  private depth = 0;
  private readonly literal = /(?:true|false|null|-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?)/y;
  constructor(private readonly text: string, private readonly comments: boolean) {}
  parse(): SyntaxNode {
    // Raw unpaired surrogate units cannot represent an exact UTF-8 before-image. Escaped
    // JSON Unicode sequences are ordinary ASCII bytes and remain valid source syntax.
    for (let index = 0; index < this.text.length; index++) {
      const unit = this.text.charCodeAt(index);
      if (unit >= 0xd800 && unit <= 0xdbff) {
        const next = this.text.charCodeAt(++index);
        if (!(next >= 0xdc00 && next <= 0xdfff)) throw new InvalidJson();
      } else if (unit >= 0xdc00 && unit <= 0xdfff) throw new InvalidJson();
    }
    const value = this.value();
    this.trivia();
    if (this.position !== this.text.length) throw new InvalidJson();
    return value;
  }
  private trivia(): void {
    for (;;) {
      while (/[\t\r\n ]/.test(this.text[this.position] ?? '') && this.position < this.text.length) this.position++;
      if (!this.comments || this.text[this.position] !== '/') return;
      if (this.text[this.position + 1] === '/') {
        this.position += 2;
        while (this.position < this.text.length && !/[\r\n]/.test(this.text[this.position]!)) this.position++;
      } else if (this.text[this.position + 1] === '*') {
        const end = this.text.indexOf('*/', this.position + 2);
        if (end === -1) throw new InvalidJson();
        this.position = end + 2;
      } else return;
    }
  }
  private string(): SyntaxNode {
    const start = this.position++;
    let escaped = false;
    while (this.position < this.text.length) {
      const character = this.text[this.position++]!;
      if (character === '"' && !escaped) {
        let value: string;
        try { value = JSON.parse(this.text.slice(start, this.position)) as string; } catch { throw new InvalidJson(); }
        return { start, end: this.position, value };
      }
      if (character.charCodeAt(0) < 32) throw new InvalidJson();
      escaped = character === '\\' && !escaped;
    }
    throw new InvalidJson();
  }
  private value(): SyntaxNode {
    if (++this.depth > 256) throw new InvalidJson();
    try {
      this.trivia();
      const start = this.position;
      const character = this.text[this.position];
      if (character === '"') return this.string();
      if (character === '{') return this.object();
      if (character === '[') return this.array();
      this.literal.lastIndex = start;
      const literal = this.literal.exec(this.text);
      if (!literal) throw new InvalidJson();
      this.position += literal[0].length;
      const value = JSON.parse(literal[0]) as JsonValue;
      if (typeof value === 'number' && !Number.isFinite(value)) throw new InvalidJson();
      return { start, end: this.position, value };
    } finally { this.depth--; }
  }
  private object(): SyntaxNode {
    const start = this.position++;
    const properties: Property[] = [];
    const value: Record<string, JsonValue> = Object.create(null) as Record<string, JsonValue>;
    this.trivia();
    while (this.text[this.position] !== '}') {
      if (this.text[this.position] !== '"') throw new InvalidJson();
      const key = this.string();
      const name = key.value as string;
      if (Object.hasOwn(value, name)) throw new InvalidJson();
      this.trivia();
      if (this.text[this.position++] !== ':') throw new InvalidJson();
      const child = this.value();
      value[name] = child.value;
      this.trivia();
      const comma = this.text[this.position] === ',' ? this.position++ : null;
      properties.push({ key: name, keyStart: key.start, value: child, comma });
      this.trivia();
      if (comma === null && this.text[this.position] !== '}') throw new InvalidJson();
      if (comma !== null && this.text[this.position] === '}' && !this.comments) throw new InvalidJson();
    }
    return { start, end: ++this.position, value, properties };
  }
  private array(): SyntaxNode {
    const start = this.position++;
    const value: JsonValue[] = [];
    this.trivia();
    while (this.text[this.position] !== ']') {
      value.push(this.value().value);
      this.trivia();
      const comma = this.text[this.position] === ',';
      if (comma) this.position++;
      this.trivia();
      if (!comma && this.text[this.position] !== ']') throw new InvalidJson();
      if (comma && this.text[this.position] === ']' && !this.comments) throw new InvalidJson();
    }
    return { start, end: ++this.position, value };
  }
}

function semantic(value: JsonValue): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(semantic).join(',')}]`;
  const record = value as { readonly [key: string]: JsonValue };
  return `{${Object.keys(record).sort().map(key => `${JSON.stringify(key)}:${semantic(record[key]!)}`).join(',')}}`;
}
interface Edit { start: number; end: number; text: string }
function applyEdits(text: string, edits: Edit[]): string {
  let result = text;
  for (const edit of edits.sort((a, b) => b.start - a.start)) result = result.slice(0, edit.start) + edit.text + result.slice(edit.end);
  return result;
}
function indentation(text: string, position: number): string {
  const start = Math.max(text.lastIndexOf('\n', position - 1), text.lastIndexOf('\r', position - 1)) + 1;
  return /^[\t ]*/.exec(text.slice(start, position))![0];
}
function render(value: JsonValue, indent: string, unit: string, newline: string): string {
  return JSON.stringify(value, null, unit).replace(/\n/g, `${newline}${indent}`);
}
function insertProperties(text: string, object: SyntaxNode, entries: readonly (readonly [string, JsonValue])[], newline: string): string {
  const properties = object.properties!;
  const last = properties.at(-1);
  const multiline = /[\r\n]/.test(text.slice(object.start, object.end));
  const parentIndent = indentation(text, object.start);
  const childIndent = properties.length && multiline ? indentation(text, properties[0]!.keyStart) : `${parentIndent}  `;
  const unit = childIndent.slice(parentIndent.length) || '  ';
  const entry = entries.map(([key, value]) =>
    `${JSON.stringify(key)}: ${render(value, multiline ? childIndent : '', multiline ? unit : '', newline)}`
  ).join(multiline ? `,${newline}${childIndent}` : ', ');
  const edits: Edit[] = [];
  const close = object.end - 1;
  const needsComma = last !== undefined && last.comma === null;
  // A compact object can end exactly where the new entry is inserted. Combine additions
  // at that offset so the separator precedes the entry, instead of being moved after it.
  const commaAtClose = needsComma && last.value.end === close;
  if (needsComma && !commaAtClose) edits.push({ start: last.value.end, end: last.value.end, text: ',' });
  // Existing trivia (including trailing comments) stays byte-identical, before the new entry.
  const prefix = multiline ? (text[close - 1] === '\n' ? '' : newline) + childIndent : (last || close > object.start + 1 ? ' ' : '');
  edits.push({ start: close, end: close, text: `${commaAtClose ? ',' : ''}${prefix}${entry}${multiline ? newline + parentIndent : ''}` });
  return applyEdits(text, edits);
}
export interface JsonServerEntryRequest {
  readonly format: 'json' | 'jsonc';
  /** Object path holding the server map, e.g. `['mcpServers']`, `['servers']` or `['mcp', 'servers']`. */
  readonly mapPath: readonly [string, ...string[]];
  readonly entryKey: string;
  /** The complete desired entry; `null` removes it. */
  readonly entry: { readonly [key: string]: JsonValue } | null;
}
export interface JsonServerEntryOutcome {
  readonly status: 'Planned' | 'NoOp' | 'Malformed';
  readonly afterImage: string | null;
  readonly operation: 'add' | 'update' | 'remove';
  readonly reason?: string;
}

/** Preserving add/update/remove of one named server entry for installer-owned launches.
 * Every byte outside the owned entry (other servers, comments, formatting) is kept; the owned entry is
 * replaced as a whole because its launch is fully determined by the installer.
 */
export function planJsonServerEntry(beforeImage: string | null, request: JsonServerEntryRequest): JsonServerEntryOutcome {
  const removing = request.entry === null;
  const comments = request.format === 'jsonc';
  const malformed = (reason: string): JsonServerEntryOutcome =>
    Object.freeze({ status: 'Malformed', afterImage: beforeImage, operation: removing ? 'remove' : 'add', reason });
  const done = (afterImage: string | null, operation: JsonServerEntryOutcome['operation']): JsonServerEntryOutcome => {
    if (afterImage !== beforeImage && afterImage !== null) {
      try { new Parser(afterImage, comments).parse(); } catch {
        return malformed('The preserving edit cannot guarantee valid JSON; the original file was kept.');
      }
    }
    return Object.freeze({ status: afterImage === beforeImage ? 'NoOp' : 'Planned', afterImage, operation });
  };
  const nest = (path: readonly string[], value: JsonValue): JsonValue =>
    path.reduceRight<JsonValue>((inner, key) => ({ [key]: inner }), value);
  const fresh = (newline: string) => `${JSON.stringify(nest([...request.mapPath, request.entryKey], request.entry), null, 2)}${newline}`;
  const text = beforeImage ?? '';
  if (!text.trim()) return removing ? done(beforeImage, 'remove') : done(fresh('\n'), 'add');
  let root: SyntaxNode;
  try { root = new Parser(text, comments).parse(); } catch {
    return malformed('The configuration is not valid JSON (or has duplicate keys); repair it before installing.');
  }
  if (!root.properties) return malformed('The configuration root must be an object.');
  const newline = /\r\n|\n|\r/.exec(text)?.[0] ?? '\n';
  let parent = root;
  let depth = 0;
  for (; depth < request.mapPath.length; depth++) {
    const property = parent.properties!.find(candidate => candidate.key === request.mapPath[depth]);
    if (!property) break;
    if (!property.value.properties) return malformed(`\`${request.mapPath.slice(0, depth + 1).join('.')}\` must be an object.`);
    parent = property.value;
  }
  const existing = depth === request.mapPath.length
    ? parent.properties!.find(property => property.key === request.entryKey) : undefined;
  if (removing) {
    if (!existing) return done(beforeImage, 'remove');
    const properties = parent.properties!;
    const index = properties.indexOf(existing);
    const comma = existing.comma ?? (index > 0 ? properties[index - 1]!.comma : null);
    const edits: Edit[] = [{ start: existing.keyStart, end: existing.value.end, text: '' }];
    if (comma !== null) edits.push({ start: comma, end: comma + 1, text: '' });
    return done(applyEdits(text, edits), 'remove');
  }
  const desired = request.entry!;
  if (existing) {
    if (!existing.value.properties) return malformed('The existing server entry must be an object.');
    const edits: Edit[] = [];
    const missing: [string, JsonValue][] = [];
    for (const [key, value] of Object.entries(desired)) {
      const property = existing.value.properties.find(item => item.key === key);
      if (!property) missing.push([key, value]);
      else if (semantic(property.value.value) !== semantic(value)) {
        const indent = indentation(text, property.keyStart);
        edits.push({ start: property.value.start, end: property.value.end,
          text: render(value, indent, indent.includes('\t') ? '\t' : '  ', newline) });
      }
    }
    let after = applyEdits(text, edits);
    if (missing.length) {
      const reparsed = new Parser(after, comments).parse();
      let map = reparsed;
      for (const key of request.mapPath) map = map.properties!.find(item => item.key === key)!.value;
      after = insertProperties(after, map.properties!.find(item => item.key === request.entryKey)!.value, missing, newline);
    }
    return done(after, 'update');
  }
  // An empty root object has no layout worth keeping: write the canonical pretty form.
  if (root.properties.length === 0 && text.trim() === '{}') return done(fresh(newline), 'add');
  const remaining = request.mapPath.slice(depth);
  const [key, value] = remaining.length === 0 ? [request.entryKey, desired as JsonValue]
    : [remaining[0]!, nest([...remaining.slice(1), request.entryKey], desired)];
  return done(insertProperties(text, parent, [[key, value]], newline), 'add');
}
