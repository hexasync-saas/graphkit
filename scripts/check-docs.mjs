#!/usr/bin/env node
/**
 * Checks the measurable rules of docs/DOCUMENTATION-STANDARD.md (section 7).
 *
 * Usage:
 *   node scripts/check-docs.mjs [file.md ...]
 *
 * With no arguments it checks every package README and every page under packages/{name}/docs/.
 * It prints one line per problem as `file:line rule message` and exits 1 when any problem exists.
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');

export const LIMITS = { codeLineChars: 80, paragraphChars: 320, paragraphSentences: 3, listItemChars: 220, tableCellChars: 180 };
const FENCE_LANGUAGES = new Set(['sh', 'ts', 'tsx', 'vue', 'css', 'json', 'text', 'mermaid']);
const FILE_COMMENT_LANGUAGES = new Set(['ts', 'tsx', 'vue', 'css']);
const FILE_COMMENT = /^(\/\/|\/\*|<!--)\s*[\w./@-]+\.(ts|tsx|vue|css|js|mjs|html)\b/;

/** Visible text: inline code kept as its content, links reduced to their text, emphasis markers removed. */
export function visible(text) {
  return text
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/`([^`]*)`/g, '$1')
    .replace(/\*\*|__/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Sentences end with . ! or ? followed by a space or the end; inline code is ignored so `a.b` is not a break. */
function sentenceCount(text) {
  const prose = text.replace(/`[^`]*`/g, 'code').replace(/\b(e\.g|i\.e|etc|vs)\./g, '$1');
  return (prose.match(/[.!?](?=\s|$)/g) ?? []).length || 1;
}

/** GitHub heading anchor. */
export function slug(heading) {
  return visible(heading)
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s_-]/gu, '')
    .replace(/\s/g, '-');
}

function headingsOf(markdown) {
  const anchors = new Set();
  const counts = new Map();
  let fenced = false;
  for (const line of markdown.split('\n')) {
    if (/^\s*```/.test(line)) fenced = !fenced;
    const match = !fenced && /^(#{1,6})\s+(.*)$/.exec(line);
    if (!match) continue;
    const base = slug(match[2]);
    const seen = counts.get(base) ?? 0;
    counts.set(base, seen + 1);
    anchors.add(seen ? `${base}-${seen}` : base);
  }
  return anchors;
}

/**
 * @param {string} file Absolute path of the Markdown file.
 * @param {string} markdown Its content.
 * @returns {{ line: number, rule: string, message: string }[]}
 */
export function checkMarkdown(file, markdown) {
  const problems = [];
  const report = (line, rule, message) => problems.push({ line, rule, message });
  const lines = markdown.split('\n');
  const ownAnchors = headingsOf(markdown);

  let fence = null; // { lang, start, firstLine }
  let block = []; // current prose block: { text, line }
  let lastHeadingLevel = 0;

  const flush = () => {
    if (!block.length) return;
    const first = block[0];
    const kind = /^\s*\|/.test(first.text)
      ? 'table'
      : /^\s*([-*+]|\d+\.)\s/.test(first.text)
        ? 'list'
        : /^\s*(>|<)/.test(first.text)
          ? 'other'
          : 'paragraph';
    if (kind === 'paragraph') {
      const text = visible(block.map((entry) => entry.text).join(' '));
      if (text.length > LIMITS.paragraphChars) report(first.line, 'paragraph-length', `${text.length} characters, limit ${LIMITS.paragraphChars}`);
      const sentences = sentenceCount(block.map((entry) => entry.text).join(' '));
      if (sentences > LIMITS.paragraphSentences) report(first.line, 'paragraph-sentences', `${sentences} sentences, limit ${LIMITS.paragraphSentences}`);
    } else if (kind === 'list') {
      let item = null;
      const finish = () => {
        if (!item) return;
        const text = visible(item.text);
        if (text.length > LIMITS.listItemChars) report(item.line, 'list-item-length', `${text.length} characters, limit ${LIMITS.listItemChars}`);
      };
      for (const entry of block) {
        const start = /^\s*([-*+]|\d+\.)\s+(.*)$/.exec(entry.text);
        if (start) {
          finish();
          item = { text: start[2], line: entry.line };
        } else if (item) item.text += ` ${entry.text.trim()}`;
      }
      finish();
    } else if (kind === 'table') {
      for (const entry of block) {
        if (/^\s*\|[\s:|-]+\|\s*$/.test(entry.text)) continue;
        const cells = entry.text.replace(/\\\|/g, '\u0000').split('|').slice(1, -1);
        for (const cell of cells) {
          const text = visible(cell.replace(/\u0000/g, '|'));
          if (text.length > LIMITS.tableCellChars) report(entry.line, 'table-cell-length', `${text.length} characters, limit ${LIMITS.tableCellChars}: "${text.slice(0, 40)}…"`);
        }
      }
    }
    block = [];
  };

  lines.forEach((raw, index) => {
    const line = index + 1;
    const fenceMatch = /^\s*```(\S*)/.exec(raw);
    if (fence) {
      if (fenceMatch && !fenceMatch[1]) {
        fence = null;
        return;
      }
      if (fence.firstLine === undefined && raw.trim()) {
        fence.firstLine = raw.trim();
        if (FILE_COMMENT_LANGUAGES.has(fence.lang) && !FILE_COMMENT.test(fence.firstLine)) report(fence.start, 'code-file-comment', `a ${fence.lang} block must start with a file comment such as // main.ts`);
      }
      if (fence.lang !== 'mermaid' && fence.lang !== 'text' && raw.trimEnd().length - fence.indent > LIMITS.codeLineChars) report(line, 'code-line-length', `${raw.trimEnd().length - fence.indent} characters, limit ${LIMITS.codeLineChars}; wrap the line`);
      if (/\bdeclare\s+(const|let|function)\b/.test(raw)) report(line, 'code-declare', 'shown code must not use declare; continue from the tutorial instead');
      return;
    }
    if (fenceMatch) {
      flush();
      const lang = fenceMatch[1];
      if (!FENCE_LANGUAGES.has(lang)) report(line, 'code-language', lang ? `unknown language "${lang}"` : 'code fence has no language');
      fence = { lang, start: line, firstLine: undefined, indent: raw.length - raw.trimStart().length };
      return;
    }

    const heading = /^(#{1,6})\s+(.*)$/.exec(raw);
    if (heading) {
      flush();
      const level = heading[1].length;
      if (/:\s*$/.test(heading[2])) report(line, 'heading-colon', 'heading ends with a colon');
      if (lastHeadingLevel && level > lastHeadingLevel + 1) report(line, 'heading-skip', `h${lastHeadingLevel} is followed by h${level}`);
      lastHeadingLevel = level;
      return;
    }

    for (const link of raw.matchAll(/\]\(([^)\s]+)\)/g)) {
      const target = link[1];
      if (/^(https?:|mailto:)/.test(target)) continue;
      const [path, anchor] = target.split('#');
      const targetFile = path ? resolve(dirname(file), path) : file;
      if (path && !existsSync(targetFile)) {
        report(line, 'link', `missing file ${target}`);
        continue;
      }
      if (anchor && targetFile.endsWith('.md')) {
        const anchors = path ? headingsOf(readFileSync(targetFile, 'utf8')) : ownAnchors;
        if (!anchors.has(anchor)) report(line, 'link', `missing anchor ${target}`);
      }
    }

    if (!raw.trim()) flush();
    else block.push({ text: raw, line });
  });
  flush();
  if (fence) report(fence.start, 'code-language', 'code fence is never closed');
  return problems;
}

function markdownFiles(dir) {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? markdownFiles(path) : name.endsWith('.md') ? [path] : [];
  });
}

export function defaultFiles(root = repoRoot) {
  const packages = join(root, 'packages');
  return readdirSync(packages).flatMap((name) => {
    const dir = join(packages, name);
    const files = existsSync(join(dir, 'README.md')) ? [join(dir, 'README.md')] : [];
    return existsSync(join(dir, 'docs')) ? [...files, ...markdownFiles(join(dir, 'docs'))] : files;
  });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const files = process.argv.length > 2 ? process.argv.slice(2).map((file) => resolve(file)) : defaultFiles();
  let total = 0;
  for (const file of files) {
    for (const problem of checkMarkdown(file, readFileSync(file, 'utf8'))) {
      total += 1;
      console.log(`${relative(process.cwd(), file)}:${problem.line} ${problem.rule} ${problem.message}`);
    }
  }
  console.log(total ? `${total} problem(s) in ${files.length} file(s).` : `No problems in ${files.length} file(s).`);
  process.exit(total ? 1 : 0);
}
