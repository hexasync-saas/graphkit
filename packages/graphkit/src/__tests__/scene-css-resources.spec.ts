import { expect, it, vi } from 'vitest';
import { hasWorkflowCssImport, resolveWorkflowCssImages } from '../scene-css-resources.js';

it('embeds string image-set candidates in raw stylesheets without resolving unrelated strings', async () => {
  const resolve = vi.fn(async (_url: string) => 'data:image/png;base64,QQ==');
  const css = String.raw`.a { content: "literal"; background: image-set("/a.png" 1x type("image/png"), url('/a.png') 2x), -webkit-image-set('/b.png' 1x); }`;
  const result = await resolveWorkflowCssImages(css, 'https://example.test/', resolve);
  expect(resolve.mock.calls.map(([url]) => url)).toEqual(['https://example.test/a.png', 'https://example.test/b.png']);
  expect(result).toContain('image-set(url("data:image/png;base64,QQ==") 1x type("image/png"), url("data:image/png;base64,QQ==") 2x)');
  expect(result).toContain('content: "literal"');
  expect(result).toContain('-webkit-image-set(url("data:image/png;base64,QQ==") 1x)');
  await expect(resolveWorkflowCssImages('image-set("/a.png" 1x)', 'https://example.test/')).rejects.toThrow(/CSS image/);
});

it('recognizes escaped image-set names and CSS string continuations', async () => {
  const resolve = vi.fn(async (_url: string) => 'data:image/png;base64,QQ==');
  const css = 'im\\61ge-set(/* candidate */ "/a\\\n.png" 1x, linear-gradient(red, blue) 2x)';
  const result = await resolveWorkflowCssImages(css, 'https://example.test/', resolve);
  expect(resolve).toHaveBeenCalledWith('https://example.test/a.png', undefined);
  expect(result).toContain('linear-gradient(red, blue)');
});

it('resolves multiple CSS URL layers without changing gradients, fragments or data URLs', async () => {
  const resolve = vi.fn(async (url: string) => `data:image/png;base64,${url.endsWith('/a.png') ? 'QQ==' : 'Qg=='}`);
  const value = 'linear-gradient(red, blue), image-set(url("/a.png") 1dppx, url("/b.png") 2dppx), url(#local), url("data:image/svg+xml,%3Csvg%3E(hi)%3C/svg%3E")';
  const output = await resolveWorkflowCssImages(value, 'https://example.test/base', resolve);
  expect(resolve).toHaveBeenCalledTimes(2); expect(resolve).toHaveBeenCalledWith('https://example.test/a.png', undefined);
  expect(output).toContain('linear-gradient(red, blue)'); expect(output).toContain('url("data:image/png;base64,QQ==")'); expect(output).toContain('url(#local)'); expect(output).toContain('data:image/svg+xml,%3Csvg%3E(hi)%3C/svg%3E');
});

it('resolves escaped CSS URLs once and does not reinterpret quoted text', async () => {
  const resolve = vi.fn(async () => 'data:image/png;base64,QQ==');
  const output = await resolveWorkflowCssImages('url("/a\\20 b.png"), url("/a%20b.png"), "url(/literal)"', 'https://example.test/', resolve);
  expect(resolve).toHaveBeenCalledOnce(); expect(resolve).toHaveBeenCalledWith('https://example.test/a%20b.png', undefined); expect(output).toContain('"url(/literal)"');
});

it('resolves CSS-escaped URL function identifiers without interpreting strings, comments or other identifiers', async () => {
  const resolve = vi.fn(async () => 'data:image/png;base64,QQ==');
  const css = String.raw`.a { background: u\72l("/a.png"), \75\72\6c('/a.png'); content: "u\72l(/literal)"; } /* u\72l(/comment) */ .b { background: my-url(/other); }`;
  const output = await resolveWorkflowCssImages(css, 'https://example.test/', resolve);
  expect(resolve).toHaveBeenCalledOnce();
  expect(resolve).toHaveBeenCalledWith('https://example.test/a.png', undefined);
  expect(output.match(/url\("data:image\/png;base64,QQ=="\)/g)).toHaveLength(2);
  expect(output).toContain(String.raw`"u\72l(/literal)"`);
  expect(output).toContain(String.raw`/* u\72l(/comment) */`);
  expect(output).toContain('my-url(/other)');
  await expect(resolveWorkflowCssImages(String.raw`u\72l("/a.png")`, 'https://example.test/')).rejects.toThrow(/CSS image/);
});

it('fails or aborts rather than silently leaving unresolved external CSS images', async () => {
  await expect(resolveWorkflowCssImages('url(https://example.test/a)', 'https://example.test/')).rejects.toThrow(/CSS image/);
  await expect(resolveWorkflowCssImages('url("https://example.test/a")', 'https://example.test/', async () => 'https://elsewhere.test/a')).rejects.toThrow(/data URL/);
  const controller = new AbortController(); const result = resolveWorkflowCssImages('url(/a)', 'https://example.test/', () => new Promise(() => {}), controller.signal);
  controller.abort(new Error('cancelled')); await expect(result).rejects.toThrow('cancelled');
});

it('distinguishes an import rule from quoted or commented text', () => {
  expect(hasWorkflowCssImport('/* @import url(x) */ .a::before { content:"@import" }')).toBe(false);
  expect(hasWorkflowCssImport('/* comment */ @import url("x.css");')).toBe(true);
  expect(hasWorkflowCssImport(String.raw`@\69mport url("x.css");`)).toBe(true);
});

it('preserves import detection for escaped, quoted, commented and malformed CSS', () => {
  // Reference scanner before replacing the substring match with a sticky match.
  const previous = (value: string): boolean => {
    let quote = '';
    for (let i = 0; i < value.length; i++) {
      const c = value[i]!;
      if (quote) { if (c === '\\') i++; else if (c === quote) quote = ''; continue; }
      if (c === '"' || c === "'") { quote = c; continue; }
      if (c === '/' && value[i + 1] === '*') { const end = value.indexOf('*/', i + 2); if (end < 0) return false; i = end + 1; continue; }
      if (c === '@') {
        const token = /^@((?:\\(?:[0-9a-f]{1,6}(?:\r\n|[\t\n\f\r ])?|[^\r\n\f])|[\w-])+)/i.exec(value.slice(i))?.[1];
        const decoded = token?.replace(/\\([0-9a-fA-F]{1,6})(?:\r\n|[\t\n\f\r ])?|\\([^\r\n\f])/g, (_match, hex: string | undefined, char: string | undefined) => hex ? String.fromCodePoint(Math.min(parseInt(hex, 16) || 0xfffd, 0x10ffff)) : char ?? '');
        if (decoded?.toLowerCase() === 'import') return true;
      }
    }
    return false;
  };
  const cases = [
    '', '@@@', '@media{} @IMPORT url(a)', '@important', '@imported',
    String.raw`@\69 mport url(a)`, String.raw`@i\6d port`, String.raw`@\000069mport`,
    '"@import" /* @import */ @media {}', '"escaped \\" @import',
    '/* unterminated @import', '@\\\nimport', '@import\\', '@\\0 import',
    '@import\\\n',
    '@IMPORT;', '@import9', '@import_', '@import-', '@import\\e9 ', '@impor',
    '@impor\\74', '@impor\\74\r\n', '@impor\\000074 x', '@impor\\74x',
    "'bad \\\n@import;'", '/* @import */ @\\49mport;',
    '@\\110000mport', '@\\d800mport', '@\\000000mport', '@impor\\\f',
  ];
  for (const css of cases) expect(hasWorkflowCssImport(css), css).toBe(previous(css));
});

it('does not confuse extended CSS at-keywords with the import at-keyword', () => {
  for (const suffix of ['é', '中', '😀', '\ud800', '\0', String.raw`\e9 `]) {
    expect(hasWorkflowCssImport(`@import${suffix} url(data:text/css,x);`), suffix).toBe(false);
  }
  expect(hasWorkflowCssImport('@importé; @import url(data:text/css,x);')).toBe(true);
});

it('recognizes imports after escaped quotes and ignores escaped at-signs outside strings', () => {
  expect(hasWorkflowCssImport(String.raw`@junk \"foo; @import url(data:text/css,x);`)).toBe(true);
  expect(hasWorkflowCssImport(String.raw`@junk \'foo; @\69mport url(data:text/css,x);`)).toBe(true);
  expect(hasWorkflowCssImport(String.raw`@junk \22 foo; @import url(data:text/css,x);`)).toBe(true);
  expect(hasWorkflowCssImport(String.raw`@\@import`)).toBe(false);
  expect(hasWorkflowCssImport(String.raw`@a\@import`)).toBe(false);
  expect(hasWorkflowCssImport(String.raw`@junk \@import; @import url(data:text/css,x);`)).toBe(true);
  expect(hasWorkflowCssImport('@junk \\\n; @import url(data:text/css,x);')).toBe(true);
  expect(hasWorkflowCssImport(String.raw`/* \" @import */ "@import"`)).toBe(false);
});

it('recognizes imports after URL tokens containing comment or bad-URL characters', () => {
  for (const prefix of [String.raw`url(/*)`, String.raw`u\72l(/*)`, String.raw`url(a(/*)`, String.raw`url("/*")`]) {
    expect(hasWorkflowCssImport(`@junk ${prefix}; @import url(data:text/css,x);`), prefix).toBe(true);
  }
  expect(hasWorkflowCssImport('@junk xurl(/*); @import url(data:text/css,x);')).toBe(false);
  expect(hasWorkflowCssImport('@junk url("@import"); /* @import */')).toBe(false);
  expect(hasWorkflowCssImport(String.raw`@junk url(a\)b); @import url(data:text/css,x);`)).toBe(true);
});

it('detects imports following a CSS bad string while preserving escaped newlines', () => {
  for (const newline of ['\n', '\r', '\r\n', '\f']) {
    expect(hasWorkflowCssImport(`@junk "bad${newline}; @import url(data:text/css,x);`)).toBe(true);
    expect(hasWorkflowCssImport(`@junk 'bad${newline}; @\\69mport url(data:text/css,x);`)).toBe(true);
    expect(hasWorkflowCssImport(`"escaped\\${newline}@import;"`)).toBe(false);
    expect(hasWorkflowCssImport(`/* ${newline} @import */ "@import"`)).toBe(false);
  }
});
