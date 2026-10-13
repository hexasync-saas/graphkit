import { parseTOML, type AST } from 'toml-eslint-parser';
function keyPath(key: AST.TOMLKey): string[] {
  return key.keys.map(component => component.type === 'TOMLBare' ? component.name : component.value);
}
interface SourceEdit { readonly start: number; readonly end: number; readonly text: string }
export type TomlFieldValue = string | number | boolean | readonly string[];
export interface TomlServerTableRequest {
  /** Server map key and server name, e.g. `['mcp_servers', 'workflow-designer']`. */
  readonly tablePath: readonly [string, string];
  /** Fields the installer owns; `null` removes the table and its descendant tables. */
  readonly fields: Readonly<Record<string, TomlFieldValue>> | null;
}
export interface TomlServerTableOutcome {
  readonly status: 'Planned' | 'NoOp' | 'Malformed' | 'Unsupported';
  readonly afterImage: string | null;
  readonly operation: 'add' | 'update' | 'remove';
  readonly reason?: string;
}

function renderTomlValue(value: TomlFieldValue): string {
  // JSON string escapes are a subset of TOML basic-string escapes.
  if (Array.isArray(value)) return `[${value.map(item => JSON.stringify(item)).join(', ')}]`;
  return typeof value === 'string' ? JSON.stringify(value) : String(value);
}

/** Preserving add/update/remove of one installer-owned `[map."name"]` table. Unrelated tables, comments
 * and user-added keys inside the owned table are kept byte-for-byte; only owned field values change.
 */
export function planTomlServerTable(beforeImage: string | null, request: TomlServerTableRequest): TomlServerTableOutcome {
  const [mapKey, name] = request.tablePath;
  const removing = request.fields === null;
  const refused = (status: 'Malformed' | 'Unsupported', reason: string): TomlServerTableOutcome =>
    Object.freeze({ status, afterImage: beforeImage, operation: removing ? 'remove' : 'add', reason });
  const text = beforeImage ?? '';
  let parsed: AST.TOMLProgram;
  try { parsed = parseTOML(text, { tomlVersion: '1.0' }); } catch {
    return refused('Malformed', 'The configuration is not valid TOML; repair it before installing.');
  }
  let owned: AST.TOMLTable | null = null;
  const descendants: AST.TOMLTable[] = [];
  for (const statement of parsed.body[0].body) {
    const path = keyPath(statement.key);
    if (path[0] !== mapKey) continue;
    if (statement.type === 'TOMLKeyValue') {
      if (path.length === 1 || path[1] === name) return refused('Unsupported', `\`${mapKey}\` is defined with dotted or inline keys; edit \`${name}\` manually.`);
      continue;
    }
    if (path.length === 1) {
      if (statement.kind === 'array' || statement.body.some(field => keyPath(field.key)[0] === name)) {
        return refused('Unsupported', `\`${name}\` is defined inline under \`[${mapKey}]\`; edit it manually.`);
      }
      continue;
    }
    if (path[1] !== name) continue;
    if (path.length > 2) { descendants.push(statement); continue; }
    if (statement.kind !== 'standard' || owned !== null) return refused('Unsupported', `\`${name}\` is declared more than once or as an array table.`);
    owned = statement;
  }
  const outcome = (afterImage: string | null, operation: TomlServerTableOutcome['operation']): TomlServerTableOutcome => {
    if (afterImage !== beforeImage) {
      try { parseTOML(afterImage ?? '', { tomlVersion: '1.0' }); } catch {
        return refused('Unsupported', 'The preserving edit cannot guarantee valid TOML; the original file was kept.');
      }
    }
    return Object.freeze({ status: afterImage === beforeImage ? 'NoOp' : 'Planned', afterImage, operation });
  };
  const apply = (edits: SourceEdit[]): string => {
    let result = text;
    for (const edit of [...edits].sort((a, b) => b.start - a.start)) result = result.slice(0, edit.start) + edit.text + result.slice(edit.end);
    return result;
  };
  const newline = /\r\n|\n|\r/.exec(text)?.[0] ?? '\n';
  const header = `[${mapKey}.${JSON.stringify(name)}]`;
  if (owned === null) {
    if (removing) return outcome(beforeImage, 'remove');
    const table = header + newline + Object.entries(request.fields!).map(([key, value]) => `${key} = ${renderTomlValue(value)}`).join(newline) + newline;
    return outcome(text + (text.length && !/[\r\n]$/.test(text) ? newline : '') + (text.length ? newline : '') + table, 'add');
  }
  const closing = parsed.tokens.find(token => token.type === 'Punctuator' && token.value === ']'
    && token.range[0] >= owned!.key.range[1] && token.loc.start.line === owned!.loc.start.line);
  if (!closing) return refused('Unsupported', 'The server table header could not be located safely.');
  if (removing) {
    // Each removed table takes its own trailing line ending and the blank separator line before it,
    // so the bytes around it read as if it had never been appended.
    const edits = [owned, ...descendants].map((table): SourceEdit => {
      let start = table.range[0];
      let end = table === owned ? Math.max(table.range[1], closing.range[1]) : table.range[1];
      const trailing = /^[\t ]*(?:\r\n|\n|\r)/.exec(text.slice(end));
      if (trailing) end += trailing[0].length;
      const blankBefore = /(?:\r\n|\n|\r)((?:\r\n|\n|\r))$/.exec(text.slice(0, start));
      if (blankBefore) start -= blankBefore[1]!.length;
      return { start, end, text: '' };
    });
    return outcome(apply(edits), 'remove');
  }
  const fields = new Map<string, AST.TOMLKeyValue>();
  for (const field of owned.body) {
    const path = keyPath(field.key);
    if (path.length === 1) fields.set(path[0]!, field);
  }
  const edits: SourceEdit[] = [];
  const missing: string[] = [];
  for (const [key, value] of Object.entries(request.fields!)) {
    const field = fields.get(key);
    if (!field) missing.push(`${key} = ${renderTomlValue(value)}`);
    else {
      const current = field.value.type === 'TOMLArray'
        ? field.value.elements.map(element => element.type === 'TOMLValue' ? element.value : undefined)
        : field.value.type === 'TOMLValue' ? field.value.value : undefined;
      if (JSON.stringify(typeof current === 'bigint' ? Number(current) : current) !== JSON.stringify(value)) {
        edits.push({ start: field.value.range[0], end: field.value.range[1], text: renderTomlValue(value) });
      }
    }
  }
  if (missing.length) {
    const lineFeed = text.indexOf('\n', closing.range[1]);
    const insertion = lineFeed < 0 ? text.length : text[lineFeed - 1] === '\r' ? lineFeed - 1 : lineFeed;
    edits.push({ start: insertion, end: insertion, text: newline + missing.join(newline) + (lineFeed < 0 ? newline : '') });
  }
  return outcome(edits.length ? apply(edits) : beforeImage, 'update');
}
