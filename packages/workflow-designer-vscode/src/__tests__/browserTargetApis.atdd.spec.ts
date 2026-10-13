/**
 * THE BROWSER TARGET API GATE, driven as a pure function.
 *
 * ⛔ THE BUILD IS THE ONLY PLACE THE GATE RUNS, and a build is not something a pull request can
 * afford to run per assertion — which is exactly the shape that let `scripts/lib/bundleContents.mjs`
 * be written before it had any test at all. Every decision the gate makes is a pure function over a
 * metafile and an injected reader, so the whole I/O matrix is driven here with no esbuild and no
 * files on disk.
 */
import { describe, expect, test } from 'vitest';
import {
  BROWSER_BUILD_TARGET,
  checkBrowserTargetApis,
  chromeVersionOfTarget,
  inspectOutputForBrowserApis,
  rulesAboveTarget,
  scanTextForBrowserApis,
  stripCommentsAndStrings,
  // eslint-disable-next-line
  // @ts-ignore -- plain ESM, no declaration file; the shapes are asserted structurally below.
} from '../../../../scripts/lib/browserTargetApis.mjs';

type Rule = { id: string; since: number; confidence: string; pattern: RegExp };

const metafileOf = (output: string, inputs: readonly string[]) => ({
  outputs: { [output]: { bytes: 1, inputs: Object.fromEntries(inputs.map(input => [input, { bytesInOutput: 1 }])) } },
});

const readerOf = (files: Record<string, string>) => async (input: string) => {
  const text = files[input];
  if (text === undefined) throw new Error(`no such input ${input}`);
  return text;
};

describe('the declared floor', () => {

  /** ⛔ A target it cannot read must refuse, never ban nothing and report green. */
  test.each(['esnext', 'node20', 'chrome', '', undefined])('refuses the unparseable target %p', target => {
    expect(() => chromeVersionOfTarget(target)).toThrow(/chromeNNN/);
  });

  test('derives the banned set from the target rather than from a second list', () => {
    const ids = (target: string): string[] => (rulesAboveTarget(target) as Rule[]).map(rule => rule.id);
    expect(ids('chrome102')).toContain('Promise.withResolvers');
    expect(ids('chrome102')).toContain('Array.prototype.toSorted');
    // Raising the floor past an API stops banning it, with nothing else edited.
    expect(ids('chrome122')).not.toContain('Promise.withResolvers');
    expect(ids('chrome122')).not.toContain('Array.prototype.toSorted');
    expect(ids('chrome122')).toContain('Promise.try');
    expect(ids('chrome999')).toEqual([]);
    // Below-floor entries are documentation and are never banned at the shipped floor.
    expect(ids('chrome102')).not.toContain('structuredClone');
    expect(ids('chrome102')).not.toContain('Object.hasOwn');
  });

  test('derives URL.canParse from its Chrome 120 landing version', () => {
    const ids = (target: string): string[] => (rulesAboveTarget(target) as Rule[]).map(rule => rule.id);
    expect(ids('chrome102')).toContain('URL.canParse');
    expect(ids('chrome120')).not.toContain('URL.canParse');
  });

});

describe('the text scan', () => {
  test('names the line of every above-floor hit', () => {
    const hits = scanTextForBrowserApis(
      'const a = 1;\nconst b = Promise.withResolvers();\nconst c = xs.toSorted();\n',
      rulesAboveTarget('chrome102'),
    ) as { id: string; line: number }[];
    expect(hits).toContainEqual(expect.objectContaining({ id: 'Promise.withResolvers', line: 2 }));
    expect(hits).toContainEqual(expect.objectContaining({ id: 'Array.prototype.toSorted', line: 3 }));
  });

  test('sees the call through whitespace a formatter may have inserted', () => {
    expect(scanTextForBrowserApis('Promise . withResolvers ()', rulesAboveTarget('chrome102'))).toHaveLength(1);
  });

  /**
   * ⛔ MEASURED, NOT HYPOTHETICAL. The first real run of this gate failed on four hits that were all
   * DOCBLOCK PROSE explaining why the built-in is avoided — including the one in this very change.
   */
  test('does not fire on the comment that explains why the API is avoided', () => {
    const text = [
      '/** Promise.withResolvers is Chrome 119, so this file uses a local deferred() instead. */',
      '// also not Object.groupBy',
      'const workerSource = `const d = Promise.withResolvers();`;',
      "const note = 'xs.toSorted() would be Chrome 110';",
      'const real = 1;',
    ].join('\n');
    expect(scanTextForBrowserApis(text, rulesAboveTarget('chrome102'))).toEqual([]);
  });

  test('blanks comments and strings without moving any line number', () => {
    const text = 'a\n/* x\ny */\nb\n';
    const stripped = stripCommentsAndStrings(text) as string;
    expect(stripped).toHaveLength(text.length);
    expect(stripped.split('\n')).toHaveLength(text.split('\n').length);
    expect(stripped).not.toContain('x');
  });

  test('does not fire on names that merely contain a banned one', () => {
    const text = 'const toSortedLabel = 1; myPromise.withResolversLike; Objects.groupByKey(x);';
    expect(scanTextForBrowserApis(text, rulesAboveTarget('chrome102'))).toEqual([]);
  });
});

describe('the gate over a metafile', () => {
  const files = {
    'src/clean.ts': 'export const a = structuredClone({});\n',
    'src/offender.ts': 'const d = Promise.withResolvers();\n',
    'src/ambiguous.ts': 'folder.with({ path });\n',
  };

  test('passes a bundle whose inputs are all at or below the floor', async () => {
    const result = await inspectOutputForBrowserApis(metafileOf('out.js', ['src/clean.ts']), 'out.js', {
      readText: readerOf(files),
    });
    expect(result.violations).toEqual([]);
    expect(result.advisories).toEqual([]);
  });

  test('fails on an above-floor API and names the file, the line and the API', async () => {
    const gate = await checkBrowserTargetApis(
      [{ metafile: metafileOf('out.js', ['src/clean.ts', 'src/offender.ts']), output: 'out.js' }],
      { readText: readerOf(files) },
    );
    expect(gate.withinGate).toBe(false);
    expect(gate.failures).toHaveLength(1);
    expect(gate.failures[0]).toContain('src/offender.ts:1');
    expect(gate.failures[0]).toContain('Promise.withResolvers');
    expect(gate.failures[0]).toContain('Chrome 119');
    expect(gate.failures[0]).toContain(BROWSER_BUILD_TARGET);
  });

  test('aggregates failures independently across all four shipped output contracts', async () => {
    const outputs = [
      'dist/extension.browser.js',
      'dist/webview/flowDiagram.js',
      'dedicated/dist/extension.browser.js',
      'dedicated/assets/playground/app.js',
    ];
    const entries = outputs.map((output, index) => ({
      metafile: metafileOf(output, [index % 2 === 0 ? 'src/offender.ts' : 'src/clean.ts']),
      output,
    }));
    const gate = await checkBrowserTargetApis(entries, { readText: readerOf(files) });
    expect(gate.inspected.map((item: { output: string }) => item.output)).toEqual(outputs);
    expect(gate.failures).toHaveLength(2);
    expect(gate.failures[0]).toContain(outputs[0]);
    expect(gate.failures[1]).toContain(outputs[2]);
  });


  /**
   * ⛔ `.with(` is indistinguishable from any other method named `with` — `vscode.Uri.prototype.with`
   * is in this repository. An ambiguous rule is REPORTED and must never fail a build, because a
   * gate that fires wrongly is a gate that gets relaxed until it catches nothing.
   */
  test('reports an ambiguous name without failing on it', async () => {
    const result = await inspectOutputForBrowserApis(metafileOf('out.js', ['src/ambiguous.ts']), 'out.js', {
      readText: readerOf(files),
    });
    expect(result.violations).toEqual([]);
    expect(result.advisories).toContainEqual(expect.objectContaining({ id: 'Array.prototype.with', line: 1 }));
  });

  test('skips an input no file backs rather than failing on the read', async () => {
    const result = await inspectOutputForBrowserApis(metafileOf('out.js', ['<define:X>', 'src/clean.ts']), 'out.js', {
      readText: readerOf(files),
    });
    expect(result.violations).toEqual([]);
  });

  test('does not inspect an unsupported API outside the selected output closure', async () => {
    const metafile = {
      outputs: {
        'out.js': { bytes: 1, inputs: { 'src/clean.ts': { bytesInOutput: 1 } } },
        'unrelated.js': { bytes: 1, inputs: { 'src/offender.ts': { bytesInOutput: 1 } } },
      },
    };
    const result = await inspectOutputForBrowserApis(metafile, 'out.js', { readText: readerOf(files) });
    expect(result.violations).toEqual([]);
  });

  /** A metafile without the output asked for is a wiring mistake, not a pass. */
  test('refuses a metafile that has no such output', async () => {
    await expect(inspectOutputForBrowserApis(metafileOf('other.js', []), 'out.js', { readText: readerOf(files) }))
      .rejects.toThrow(/has no output out\.js/);
  });

  ;
});
