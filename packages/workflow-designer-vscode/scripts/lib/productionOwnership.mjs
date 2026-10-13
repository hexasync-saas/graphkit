export const REQUIRED_PRODUCTION_OUTPUTS = Object.freeze({
  'package-node': 'dist/index.js',
  'extension-node': 'dist/extension.node.js',
  'bridge-node': 'dist/playground-bridge-server.cjs',
  'extension-browser': 'dist/extension.browser.js',
  'mcp-api-node': 'dist/mcp/dist/index.js',
  'mcp-stdio-node': 'dist/mcp/dist/stdio.js',
  'playground-browser': 'assets/playground/app.js',
  'extension-node-ports': 'dist/nodePorts.node.js',
});

export const validateProductionOwnershipGraphs = productionOwnership => {
  const failures = [];
  if (productionOwnership?.schemaVersion !== 1) {
    failures.push('Production ownership schema is unavailable');
  }
  const graphs = Array.isArray(productionOwnership?.graphs) ? productionOwnership.graphs : [];
  for (const [role, path] of Object.entries(REQUIRED_PRODUCTION_OUTPUTS)) {
    const matching = graphs.filter(graph => graph?.role === role);
    if (matching.length !== 1
      || !Array.isArray(matching[0]?.outputs)
      || !matching[0].outputs.some(output => output?.path === path)
      || !matching[0]?.metafile?.outputs?.[path]) {
      failures.push(`Missing or ambiguous production consumer graph: ${role}/${path}`);
    }
  }
  return failures;
};

/** The installed extension has no TypeScript consumers or source-map sources. */
export const unusableVsixFile = path => /\.d\.[cm]?ts$|\.map$/u.test(path);

export const requiredVsixFiles = ownership => [...new Set([
  'package.json', 'README.md', 'CHANGELOG.md', 'images/icon.png',
  'LICENSE.txt', 'THIRD-PARTY-NOTICES', 'dist/mcp/LICENSE', 'dist/mcp/THIRD-PARTY-NOTICES',
  'dist/mcp/package.json', 'dist/mcp/release-cohort.json',
  'assets/release-cohort.json',
  'assets/intellisense/designer-profile.schema.json',
  'assets/intellisense/sample-workflow.schema.json',
  'assets/playground/index.html',
  ...Object.values(REQUIRED_PRODUCTION_OUTPUTS),
  ...(ownership.graphs ?? []).flatMap(graph => graph.outputs.map(output => output.path)),
  ...(ownership.dynamicDependencies ?? []).flatMap(dependency => dependency.files.map(file => file.path)),
  ...(ownership.obligationAssets ?? []).map(asset => asset.path === 'LICENSE' ? 'LICENSE.txt' : asset.path),
].filter(path => !unusableVsixFile(path)))].sort();

export const qualifyVsixFiles = (files, ownership, { packed = false } = {}) => {
  // vsce deliberately lowercases these two package-owned document members in the archive.
  const expected = requiredVsixFiles(ownership).map(path =>
    packed && ['README.md', 'CHANGELOG.md'].includes(path) ? path.toLowerCase() : path);
  const actual = new Set(files);
  const required = new Set(expected);
  const failures = [
    ...expected.filter(path => !actual.has(path)).map(path => `VSIX missing ${path}`),
    ...files.filter(path => !required.has(path)).map(path => `VSIX ${unusableVsixFile(path) ? 'unusable' : 'unaccounted'} asset ${path}`),
  ];
  return { pass: failures.length === 0, failures, required: expected };
};
