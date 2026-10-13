import { stat } from 'node:fs/promises';

/**
 * AD-38 §2's BUNDLE CONTENT GATE — what may not be inside the two extension-host entry bundles.
 *
 * ⛔ THIS EXISTS BECAUSE NO UNIT TEST CAN SEE THE REGRESSION IT CATCHES. Before fa85ecd,
 * `actualReleaseCohort.ts` imported nine version constants from nine package BARRELS and the bridge
 * imported the playground barrel; each specifier dragged its package's whole dependency graph, so
 * `dist/extension.node.js` carried React, React-DOM, Vue, @vue-flow, @xyflow, @babel/parser and d3
 * — 2,348,136 B of rendering framework in a file whose only job is to register thirteen commands.
 * Every unit test passed throughout. The only thing that noticed was cold activation time, and only
 * indirectly, on a host smoke nobody runs on a pull request.
 *
 * The moment anyone writes `from '@beehexa/workflow-designer-playground'` in an entry point — or adds
 * a static bridge import back — all of it returns. So the ban is asserted against esbuild's
 * METAFILE, which lists every input that actually made it into each output, rather than against the
 * source text: a transitive re-entry through a barrel is exactly the case a grep over `src/` cannot
 * see.
 */
export const FORBIDDEN_BUNDLE_PACKAGES = Object.freeze([
  'react-dom',
  'react',
  'vue',
  '@vue/*',
  '@vue-flow/*',
  '@xyflow/*',
  '@babel/parser',
  'd3-*',
]);

/** Production host roots are explicit; dependency reachability, not byte headroom, is binding. */
export const EXTENSION_HOST_OUTPUTS = Object.freeze([
  'dist/extension.node.js',
  'dist/extension.browser.js',
]);

/**
 * The npm package an esbuild metafile input path belongs to, or `null` for first-party source.
 *
 * ⚠️ The LAST `node_modules/` wins: a nested install is `a/node_modules/b/node_modules/react/…`, and
 * attributing that input to `b` would hide the very thing being banned.
 */
export const packageOfInput = (input) => {
  const marker = input.lastIndexOf('node_modules/');
  if (marker === -1) return null;
  const segments = input.slice(marker + 'node_modules/'.length).split('/');
  if (segments.length === 0 || segments[0] === '') return null;
  return segments[0].startsWith('@') ? segments.slice(0, 2).join('/') : segments[0];
};

/**
 * ⛔ PATTERNS, NOT SUBSTRINGS. `react` must not match `react-is` and `vue` must not match
 * `vuex`, or the gate would fail on innocent packages and be relaxed until it caught nothing. A
 * pattern is either an exact package name or a `*`-terminated prefix (`@vue/*`, `d3-*`).
 */
export const matchForbiddenPackage = (packageName, patterns = FORBIDDEN_BUNDLE_PACKAGES) => {
  if (packageName === null || packageName === undefined) return null;
  for (const pattern of patterns) {
    if (pattern.endsWith('*')) {
      if (packageName.startsWith(pattern.slice(0, -1))) return pattern;
    } else if (packageName === pattern) {
      return pattern;
    }
  }
  return null;
};

/**
 * Every banned input that reached one output of a metafile, named with the package that brought it
 * and with the first-party import chain esbuild recorded for it.
 */
export const inspectBundleOutput = (metafile, outputKey, patterns = FORBIDDEN_BUNDLE_PACKAGES) => {
  const output = metafile?.outputs?.[outputKey];
  if (output === undefined) {
    throw new Error(
      `The esbuild metafile has no output ${outputKey}. Known outputs: `
      + `${Object.keys(metafile?.outputs ?? {}).join(', ') || '(none)'}.`,
    );
  }
  const offenders = new Map();
  for (const input of Object.keys(output.inputs ?? {})) {
    const packageName = packageOfInput(input);
    const pattern = matchForbiddenPackage(packageName, patterns);
    if (pattern === null) continue;
    const existing = offenders.get(packageName);
    if (existing === undefined) {
      offenders.set(packageName, { packageName, pattern, inputCount: 1, firstInput: input });
    } else {
      existing.inputCount += 1;
    }
  }
  return {
    output: outputKey,
    bytes: output.bytes ?? 0,
    inputCount: Object.keys(output.inputs ?? {}).length,
    offenders: [...offenders.values()].sort((a, b) => a.packageName.localeCompare(b.packageName)),
  };
};

export const bundleContentsOverrunMessage = (inspected) =>
  `${inspected.output} carries banned framework code: `
  + `${inspected.offenders.map(entry =>
    `${entry.packageName} (matched ${entry.pattern}, ${entry.inputCount} input`
    + `${entry.inputCount === 1 ? '' : 's'}, e.g. ${entry.firstInput})`).join('; ')}. `
  + 'An extension-host entry point must not pull a rendering framework — see '
  + 'scripts/lib/bundleContents.mjs for why.';


/**
 * The emitted framework ownership gate. Returns every offending output rather than throwing
 * so the production build can report the actual package boundaries that failed.
 */
export const checkBundleContents = (metafile, {
  outputs = EXTENSION_HOST_OUTPUTS,
  patterns = FORBIDDEN_BUNDLE_PACKAGES,
} = {}) => {
  const failures = [];
  const inspected = [];
  for (const outputKey of outputs) {
    const result = inspectBundleOutput(metafile, outputKey, patterns);
    inspected.push(result);
    if (result.offenders.length !== 0) failures.push(bundleContentsOverrunMessage(result));
  }
  return { inspected, failures, withinGate: failures.length === 0 };
};

/**
 * ⛔ THE METAFILE'S `bytes` IS esbuild's OWN COUNT, so it is cross-checked against the file on disk.
 * A metafile describing an output that was not written must not qualify dependency ownership
 * against an imaginary artifact.
 */
export const assertBundleBytesOnDisk = async (packageRoot, inspected) => {
  const failures = [];
  for (const result of inspected) {
    const onDisk = (await stat(new URL(result.output, packageRoot))).size;
    if (onDisk !== result.bytes) {
      failures.push(
        `${result.output} is ${onDisk} B on disk but the metafile reports ${result.bytes} B.`,
      );
    }
  }
  return failures;
};
