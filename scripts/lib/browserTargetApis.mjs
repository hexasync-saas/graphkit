import { readFile } from 'node:fs/promises';

/**
 * THE BROWSER FLOOR, DECLARED ONCE — and the gate that proves the code actually honours it.
 *
 * ⛔ WHY THIS FILE EXISTS. The root and dedicated builds emit four shipped browser outputs at
 * `target: chrome102`: both browser extensions, the root Webview, and the dedicated playground.
 * esbuild lowers SYNTAX to a target and NOTHING ELSE: it will happily emit `Promise.withResolvers()`
 * — a V8 12.0 / Chrome 119 built-in — into a chrome102 bundle, where it is a `TypeError` at first
 * call on a floor-era web host. There is no esbuild setting that refuses this; `supported` covers
 * syntax features, not library surface. So the floor was only ever a claim, and five
 * `Promise.withResolvers` call sites sat in browser-reachable IndexedDB code for months,
 * unreachable by luck rather than by a rule. Nothing would have caught the import that made them
 * reachable. This is that rule.
 *
 * ⛔ IT CANNOT DRIFT FROM THE DECLARED TARGET, which is the whole point. `BROWSER_BUILD_TARGET` is
 * the single string every production and exact-mirror browser build passes to esbuild, and the
 * banned set is DERIVED from it by comparing each API's landing version against it. Raising the
 * target to `chrome122` automatically stops banning the Chrome 110–122 APIs — and automatically
 * keeps banning the ones above it. There is no second list to remember to edit.
 *
 * ⛔ IT SCANS THE METAFILE'S INPUTS, not `src/` and not the minified output. The metafile lists every
 * file that actually reached a given output, including ones pulled in transitively through a barrel
 * from another workspace package or from `node_modules` — which is exactly the case a grep over this
 * package's `src/` cannot see, and exactly how the five call sites would have become reachable.
 * Scanning the inputs rather than the minified bundle means a hit can name a FILE AND A LINE instead
 * of a byte offset into one long line.
 */
export const BROWSER_BUILD_TARGET = 'chrome102';

/**
 * ⚠️ `confidence` is load-bearing and is not a softening of the gate.
 *
 * A textual scan can identify `Promise.withResolvers`, `Object.groupBy` or `.toSorted(` with no
 * plausible false positive — no one else owns those names. `Array.prototype.with` is different:
 * `.with(` is indistinguishable from a call to ANY method named `with`, and this repository already
 * has one (`src/adapters/updateCheck.ts:154`, `vscode.Uri.prototype.with`). Failing a build on that
 * would be a wrong failure, and a gate that fires wrongly gets relaxed until it catches nothing —
 * which is how the residual this file closes came to exist. So `ambiguous` rules are REPORTED on
 * every build and do not fail it, and the honest gap is written down here rather than papered over
 * with an allowlist that would need editing every time someone names a method `with`.
 *
 * `since` is the Chrome version the API shipped in. Entries BELOW the current target are kept
 * deliberately: they document what was checked and they re-arm by themselves if the floor is ever
 * lowered.
 */
export const BROWSER_API_RULES = Object.freeze([
  { id: 'Promise.withResolvers', since: 119, confidence: 'exact', pattern: /\bPromise\s*\.\s*withResolvers\b/g },
  { id: 'Promise.try', since: 128, confidence: 'exact', pattern: /\bPromise\s*\.\s*try\s*\(/g },
  { id: 'Object.groupBy', since: 117, confidence: 'exact', pattern: /\bObject\s*\.\s*groupBy\b/g },
  { id: 'Map.groupBy', since: 117, confidence: 'exact', pattern: /\bMap\s*\.\s*groupBy\b/g },
  { id: 'Array.fromAsync', since: 121, confidence: 'exact', pattern: /\bArray\s*\.\s*fromAsync\b/g },
  { id: 'RegExp.escape', since: 136, confidence: 'exact', pattern: /\bRegExp\s*\.\s*escape\b/g },
  { id: 'Iterator.from', since: 122, confidence: 'exact', pattern: /\bIterator\s*\.\s*from\b/g },
  { id: 'URL.canParse', since: 120, confidence: 'exact', pattern: /\bURL\s*\.\s*canParse\s*\(/g },
  { id: 'Array.prototype.toSorted', since: 110, confidence: 'exact', pattern: /\.\s*toSorted\s*\(/g },
  { id: 'Array.prototype.toReversed', since: 110, confidence: 'exact', pattern: /\.\s*toReversed\s*\(/g },
  { id: 'Array.prototype.toSpliced', since: 110, confidence: 'exact', pattern: /\.\s*toSpliced\s*\(/g },
  { id: 'String.prototype.isWellFormed', since: 111, confidence: 'exact', pattern: /\.\s*isWellFormed\s*\(/g },
  { id: 'String.prototype.toWellFormed', since: 111, confidence: 'exact', pattern: /\.\s*toWellFormed\s*\(/g },
  { id: 'Set.prototype.isDisjointFrom', since: 122, confidence: 'exact', pattern: /\.\s*isDisjointFrom\s*\(/g },
  { id: 'Set.prototype.isSubsetOf', since: 122, confidence: 'exact', pattern: /\.\s*isSubsetOf\s*\(/g },
  { id: 'Set.prototype.isSupersetOf', since: 122, confidence: 'exact', pattern: /\.\s*isSupersetOf\s*\(/g },
  { id: 'Set.prototype.symmetricDifference', since: 122, confidence: 'exact', pattern: /\.\s*symmetricDifference\s*\(/g },
  // Below the floor, kept as documentation of what was checked; see the note above.
  { id: 'structuredClone', since: 98, confidence: 'exact', pattern: /\bstructuredClone\s*\(/g },
  { id: 'Object.hasOwn', since: 93, confidence: 'exact', pattern: /\bObject\s*\.\s*hasOwn\b/g },
  { id: 'Array.prototype.at', since: 92, confidence: 'exact', pattern: /\.\s*at\s*\(\s*-/g },
  // ⚠️ Ambiguous: `union`/`intersection`/`difference`/`with` are ordinary method names.
  { id: 'Set.prototype.union', since: 122, confidence: 'ambiguous', pattern: /\.\s*union\s*\(/g },
  { id: 'Set.prototype.intersection', since: 122, confidence: 'ambiguous', pattern: /\.\s*intersection\s*\(/g },
  { id: 'Set.prototype.difference', since: 122, confidence: 'ambiguous', pattern: /\.\s*difference\s*\(/g },
  { id: 'Array.prototype.with', since: 110, confidence: 'ambiguous', pattern: /\.\s*with\s*\(/g },
]);

/**
 * The numeric Chrome version a `chromeNNN` esbuild target names.
 *
 * ⛔ IT THROWS on anything else rather than defaulting. A target this cannot parse would silently
 * ban nothing, which is the one failure mode a gate must not have.
 */
export const chromeVersionOfTarget = (target) => {
  const match = /^chrome(\d+)(?:\.\d+)*$/.exec(String(target));
  if (match === null) {
    throw new Error(
      `browserTargetApis cannot read the esbuild target ${JSON.stringify(target)}. It understands `
      + '`chromeNNN` only; a target it cannot parse would ban nothing and pass everything.',
    );
  }
  return Number(match[1]);
};

/** Every rule whose API landed ABOVE the declared floor, i.e. the ones a bundle may not contain. */
export const rulesAboveTarget = (target = BROWSER_BUILD_TARGET, rules = BROWSER_API_RULES) => {
  const floor = chromeVersionOfTarget(target);
  return rules.filter(rule => rule.since > floor);
};

/**
 * CODE ONLY — comments and string literals blanked out, newlines preserved.
 *
 * ⛔ WITHOUT THIS THE GATE FAILS ON ITS OWN DOCUMENTATION. Measured on the first run: the four hits
 * in `dist/extension.browser.js` were all PROSE — the docblocks in `jsonataEvaluator.ts` and
 * `workflowDesignStores.ts` that explain why `Promise.withResolvers` is not used there. A gate that
 * reddens on the comment describing the fix is a gate that gets deleted. String literals go too,
 * for the same reason in a different costume: `jsonataEvaluator.ts` carries the worker's source as
 * a template literal, which is Node code shipped as data and never evaluated by the browser.
 *
 * ⛔ REUSED, NOT COPIED (BMAD boundary gate, 2026-10-05). `scripts/lib/bmadDocumentBoundary.mjs` at the
 * repository root needs the same scanner for the opposite question: it must blank COMMENTS (a comment
 * citing a BMAD document is explicitly legal) while KEEPING string literals (a path literal is the very
 * thing it fails on), and it must understand `#` line comments because it also reads `.sh` and `.yaml`.
 * That is this character scanner with two knobs rather than a second character scanner, because two
 * copies of a quote-tracking loop drift and the drift is invisible until one of them desynchronises.
 * The DEFAULTS are exactly the behaviour this file has always had, so nothing above changes.
 *
 * ⚠️ AN APPROXIMATION, deliberately. This is a character scanner, not a parser: a regex literal
 * containing an unbalanced quote could desynchronise it. Every character it removes is replaced by
 * a space rather than deleted, so a `:line` in a finding still points at the real line, and the
 * failure mode of a desync is a MISSED hit rather than a false one — which is the right direction
 * for a gate whose false positives would get it waived. The exact-name rules below are what carry
 * the weight; this only decides where they are allowed to look.
 */
export const stripCommentsAndStrings = (text, {
  strings = true,
  lineComments = ['//'],
  blockComments = true,
} = {}) => {
  const out = text.split('');
  const blank = (from, to) => {
    for (let index = from; index < to && index < out.length; index += 1) {
      if (out[index] !== '\n') out[index] = ' ';
    }
  };
  let index = 0;
  while (index < text.length) {
    const two = text.slice(index, index + 2);
    /**
     * ⚠️ A ONE-CHARACTER marker (`#`) must sit at line start or after whitespace, so `$#`, `foo#bar` and
     * a URL fragment are not read as comments. `//` needs no such guard: in the languages that use it a
     * `//` outside a string is always a comment, and `a//b` is not valid division.
     */
    const lineMarker = lineComments.find((marker) =>
      text.startsWith(marker, index)
      && (marker.length > 1 || index === 0 || /\s/.test(text[index - 1])));
    if (lineMarker !== undefined) {
      const end = text.indexOf('\n', index);
      blank(index, end === -1 ? text.length : end);
      index = end === -1 ? text.length : end;
    } else if (blockComments && two === '/*') {
      const end = text.indexOf('*/', index + 2);
      const stop = end === -1 ? text.length : end + 2;
      blank(index, stop);
      index = stop;
    } else if (text[index] === "'" || text[index] === '"' || text[index] === '`') {
      const quote = text[index];
      let cursor = index + 1;
      while (cursor < text.length) {
        if (text[cursor] === '\\') { cursor += 2; continue; }
        if (text[cursor] === quote) break;
        if (quote !== '`' && text[cursor] === '\n') break;
        cursor += 1;
      }
      /**
       * ⛔ The span is always CONSUMED even when it is not blanked. A `#` or `//` inside a string literal
       * is not a comment, so skipping over it is what keeps `'https://x'` and `'a#b'` intact.
       */
      if (strings) blank(index, Math.min(cursor + 1, text.length));
      index = Math.min(cursor + 1, text.length);
    } else {
      index += 1;
    }
  }
  return out.join('');
};

/** 1-indexed line of a character offset — so a finding names a place a person can open. */
const lineOfOffset = (text, offset) => {
  let line = 1;
  for (let index = 0; index < offset && index < text.length; index += 1) {
    if (text.charCodeAt(index) === 10) line += 1;
  }
  return line;
};

export const scanTextForBrowserApis = (source, rules) => {
  const text = stripCommentsAndStrings(source);
  const hits = [];
  for (const rule of rules) {
    const pattern = new RegExp(rule.pattern.source, 'g');
    let match;
    while ((match = pattern.exec(text)) !== null) {
      hits.push({ id: rule.id, since: rule.since, confidence: rule.confidence, line: lineOfOffset(text, match.index) });
      if (match[0].length === 0) pattern.lastIndex += 1;
    }
  }
  return hits;
};

/**
 * Every above-floor API reached by one metafile output, named with the input file and line.
 *
 * `readText` is injected so the unit suite can drive the whole decision without a build on disk.
 */
export const inspectOutputForBrowserApis = async (metafile, outputKey, {
  target = BROWSER_BUILD_TARGET,
  rules = BROWSER_API_RULES,
  packageRoot,
  readText = async (input) => readFile(new URL(input, packageRoot), 'utf8'),
} = {}) => {
  const output = metafile?.outputs?.[outputKey];
  if (output === undefined) {
    throw new Error(
      `The esbuild metafile has no output ${outputKey}. Known outputs: `
      + `${Object.keys(metafile?.outputs ?? {}).join(', ') || '(none)'}.`,
    );
  }
  const above = rulesAboveTarget(target, rules);
  const violations = [];
  const advisories = [];
  for (const input of Object.keys(output.inputs ?? {})) {
    let text;
    try {
      text = await readText(input);
    } catch {
      // A virtual or generated input esbuild reports but no file backs; nothing to scan.
      continue;
    }
    for (const hit of scanTextForBrowserApis(text, above)) {
      (hit.confidence === 'exact' ? violations : advisories).push({ ...hit, input, output: outputKey });
    }
  }
  const order = (a, b) => a.input.localeCompare(b.input) || a.line - b.line || a.id.localeCompare(b.id);
  return { output: outputKey, target, violations: violations.sort(order), advisories: advisories.sort(order) };
};

export const browserTargetApiOverrunMessage = (inspected) =>
  `${inspected.output} is built at esbuild target ${inspected.target} but uses APIs that do not `
  + `exist there: ${inspected.violations.map(hit =>
    `${hit.id} (Chrome ${hit.since}) at ${hit.input}:${hit.line}`).join('; ')}. `
  + 'esbuild lowers syntax, never library APIs, so this reaches a floor-era web host as a TypeError '
  + 'at first call — see scripts/lib/browserTargetApis.mjs. Use a local helper (e.g. '
  + 'workflow-designer-core/src/jsonataEvaluator.ts `deferredWorker`, '
  + 'workflow-designer-mcp/src/deferred.ts) rather than raising the target to make this pass.';

/** The whole gate over a set of browser-targeted outputs; returns failures rather than throwing. */
export const checkBrowserTargetApis = async (entries, options = {}) => {
  const failures = [];
  const inspected = [];
  for (const { metafile, output } of entries) {
    const result = await inspectOutputForBrowserApis(metafile, output, options);
    inspected.push(result);
    if (result.violations.length !== 0) failures.push(browserTargetApiOverrunMessage(result));
  }
  return { inspected, failures, withinGate: failures.length === 0 };
};
