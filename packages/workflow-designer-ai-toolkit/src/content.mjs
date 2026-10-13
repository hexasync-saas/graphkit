import { mkdir, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

const catalog = [
  { name: 'workflow-designer', description: 'Choose Workflow Designer packages, explain portable profile and rendering responsibilities, or get a first workflow rendering working without installing unrelated tools.', docs: ['overview', 'package-selection-reference', 'quickstart', 'best-practices'], steps: ['Identify the host framework and the requested surface before selecting packages.', 'Read the package-selection reference and quickstart. Install only the packages the application needs; skills do not require MCP or the playground.', 'Keep workflow data, portable profile policy, compiled scene, renderer adapter and host integration separate.', 'Use the canonical example closest to the requested host, then exercise a real workflow render.'] },
  { name: 'workflow-designer-profiles', description: 'Author, validate, import or export Workflow Designer profile YAML, schemas, layout, themes and portable configuration.', docs: ['designer-profile-contract', 'authoring-vocabulary-reference', 'examples', 'best-practices'], steps: ['Read the profile contract and closed authoring vocabulary before adding fields.', 'Start with a canonical profile example; preserve schemaVersion and distinguish source profile from compiled profile.', 'Check the exact schema path, type, limits and precedence rather than inferring them from YAML in the workspace.', 'Validate with the profile package or an available MCP validation tool; report diagnostic codes and change only implicated fields.'] },
  { name: 'workflow-designer-styling', description: 'Customize Workflow Designer semantic tokens, themes, shapes, node styles, content slots and style precedence.', docs: ['global-styling', 'styles-and-content-overrides', 'authoring-vocabulary-reference', 'designer-profile-contract'], steps: ['Read global styling and the vocabulary reference to choose supported tokens, style regions and value types.', 'Separate global theme policy from node overrides and host instance styles.', 'Read content override precedence before introducing a custom renderer component or inline content.', 'Verify supported renderer reach and render both matched and fallback nodes; do not invent CSS or profile fields.'] },
  { name: 'workflow-designer-embedding', description: 'Integrate Workflow Designer in React, Vue or vanilla DOM hosts with lifecycle, compilation, renderer registration and updates.', docs: ['embedding-react', 'embedding-vue', 'embedding-vanilla', 'quickstart'], steps: ['Select the single framework-specific embedding chapter matching the application.', 'Use its complete example and peer dependencies; compile workflow/profile/design through the public core API.', 'Register the matching renderer capabilities and preserve the documented mount/update/dispose lifecycle.', 'Prove initial rendering and subsequent updates in the actual host; dispose the renderer on unmount.'] },
  { name: 'workflow-designer-rules', description: 'Configure Workflow Designer node matching, priorities, type resolution, fallback shapes and connectivity/arrow rules.', docs: ['designer-profile-contract', 'authoring-vocabulary-reference', 'examples', 'diagnostics-reference'], steps: ['Read node rule matching fields and rule precedence from the profile contract and vocabulary.', 'Keep authored workflow step types distinct from renderer node types and use canonical type resolution.', 'Read connectivity rule fields, endpoint matching and arrow/marker constraints before changing edges.', 'Exercise a matching rule, a competing rule and a fallback; check diagnostics rather than silently dropping edges.'] },
  { name: 'workflow-designer-troubleshooting', description: 'Explain and resolve Workflow Designer validation, compilation, rendering, storage or host diagnostics using canonical codes and symptom guidance.', docs: ['troubleshooting', 'diagnostics-reference', 'glossary', 'best-practices'], steps: ['Capture the exact diagnostic code, phase, workflow path and visible symptom without copying secrets.', 'Find that code in troubleshooting and diagnostics references; distinguish host failures from invalid portable policy.', 'Use the documented smallest correction and re-run the failing operation.', 'Report remaining limitations explicitly; do not hide diagnostics or change unrelated configuration.'] },
  { name: 'workflow-designer-mcp', description: 'Configure or use the independent Workflow Designer MCP knowledge server, its canonical resources, tools and prompts in supported AI clients.', docs: ['mcp-contract-surface', 'vscode-intellisense-mcp', 'best-practices'], steps: ['Read the current MCP contract surface for exact advertised resource URIs, tool names and input contracts.', 'For offline or skills-only work, read the local canonical references directly; MCP is optional.', 'For client setup use workflow-designer-ai-toolkit install --client <id> --scope user|project --mcp-only --dry-run, then explicitly apply it.', 'For local verification use --mcp-package=/absolute/self-contained-server.tgz, or --mcp-command=/absolute/bundled/stdio.js. Never install the playground just to use MCP.', 'VS Code with the Workflow Designer extension already has a provider; do not register a duplicate server.'] },
  { name: 'workflow-designer-playground', description: 'Use the optional Workflow Designer playground for interactive profile authoring, import/export and local preview, without coupling it to skills or MCP.', docs: ['playground', 'designer-profile-contract', 'troubleshooting'], steps: ['Read the playground chapter and decide whether interactive authoring is actually required.', 'Keep playground preview state separate from portable profile persistence and source workflow data.', 'Follow the documented import/export and profile validation workflow; check host filesystem and trust capabilities before saving.', 'Prove the visible preview and resulting saved or exported profile. The playground is optional and is never installed by this toolkit.'] },
];

const slug = title => title.toLowerCase().replace(/[^\p{L}\p{N}\s-]/gu, '').trim().replace(/\s+/g, '-');

// Split at Markdown headings outside code fences, retaining exact canonical content.
function sections(content) {
  const output = [];
  let lines = [], fence = null;
  for (const line of content.split('\n')) {
    const marker = /^\s*(`{3,}|~{3,})/.exec(line)?.[1];
    if (marker) {
      if (fence === null) fence = marker[0];
      else if (marker[0] === fence) fence = null;
    }
    if (!fence && /^#{1,3} /.test(line) && lines.length) {
      output.push(lines.join('\n') + '\n'); lines = [];
    }
    lines.push(line);
  }
  if (lines.length) output.push(lines.join('\n'));
  return output;
}

export async function generateSkills(root, docs) {
  const documents = docs.consumerDocumentationBundle;
  const metadata = new Map(docs.consumerDocumentationManifest.map(doc => [doc.id, doc]));
  const chunks = new Map(documents.map(doc => [doc.id, sections(doc.content)]));
  const targets = new Map();
  for (const doc of documents) {
    targets.set(doc.uri, `${doc.id}-01.md`);
    chunks.get(doc.id).forEach((chunk, index) => {
      for (const match of chunk.matchAll(/^#{1,6} (.+)$/gm)) targets.set(`${doc.uri}#${slug(match[1])}`, `${doc.id}-${String(index + 1).padStart(2, '0')}.md#${slug(match[1])}`);
    });
  }
  await rm(join(root, 'skills'), { recursive: true, force: true });
  for (const skill of catalog) {
    const base = join(root, 'skills', skill.name);
    await mkdir(join(base, 'references'), { recursive: true });
    const start = skill.docs.map(id => {
      const doc = metadata.get(id);
      if (!doc) throw new Error(`Unknown canonical document ${id}`);
      return `- [${doc.title}](references/${id}-01.md): ${doc.summary}`;
    }).join('\n');
    await writeFile(join(base, 'SKILL.md'), `---\nname: ${skill.name}\ndescription: ${JSON.stringify(skill.description)}\n---\n\n# ${skill.name}\n\n## Workflow\n\n${skill.steps.map((step, index) => `${index + 1}. ${step}`).join('\n')}\n\n## Canonical references\n\n${start}\n\nRead only the relevant sections from [the complete reference index](references/INDEX.md). These files are generated from @beehexa/workflow-designer-docs, not from unrelated integration-domain documentation. Skills work without MCP, an extension or a playground. If MCP is available, discover its current tools and resources before calling them; do not infer syntax.\n`);
    const index = ['# Canonical Workflow Designer references', '', 'Generated from the same documentation package used by the MCP server. Local pages retain canonical resource identity.'];
    for (const doc of documents) {
      const title = metadata.get(doc.id)?.title ?? doc.id;
      for (let number = 0; number < chunks.get(doc.id).length; number++) {
        const chunk = chunks.get(doc.id)[number];
        const file = `${doc.id}-${String(number + 1).padStart(2, '0')}.md`;
        const rewritten = chunk.replace(/\]\((bwd:\/\/docs\/[^)\s]+)\)/g, (whole, uri) => targets.has(uri) ? `](${targets.get(uri)})` : whole);
        await writeFile(join(base, 'references', file), `<!-- Canonical source: ${doc.uri}; section ${number + 1} -->\n${rewritten}`);
        index.push(`- [${title}, section ${number + 1}](${file}) — ${doc.uri}`);
      }
    }
    index.push('- [Canonical profile examples](profile-examples.md) — bwd://examples/profiles');
    await writeFile(join(base, 'references/INDEX.md'), index.join('\n') + '\n');
    const examples = docs.canonicalProfileExamples.map(example => `## ${example.id}\n\n${example.explanation}\n\n\`\`\`yaml\n${example.canonicalYaml}\n\`\`\`\n`).join('\n');
    await writeFile(join(base, 'references/profile-examples.md'), `# Canonical profile examples\n\nSource: bwd://examples/profiles\n\n${examples}`);
  }
}

export async function generateManifests(root, version) {
  const name = 'workflow-designer';
  const description = 'Workflow Designer canonical profile, rendering, embedding and troubleshooting skills with an optional independent MCP server.';
  const common = { version, description, author: { name: 'BeeHexa' }, license: 'SEE LICENSE IN LICENSE', keywords: ['workflow-designer', 'profiles', 'mcp', 'agent-skills'] };
  const server = { command: 'npx', args: ['--yes', '--package=@beehexa/workflow-designer-mcp@latest', 'workflow-designer-mcp'] };
  const mcpServers = { 'beehexa-workflow-designer': server };
  const manifests = {
    '.mcp.json': { mcpServers },
    '.claude-plugin/plugin.json': { name, ...common },
    '.claude-plugin/marketplace.json': { name: 'beehexa-workflow-designer', owner: common.author, plugins: [{ name, source: './', ...common }] },
    '.codex-plugin/plugin.json': { name, ...common, skills: './skills/', mcpServers: './.mcp.json', interface: { displayName: 'Workflow Designer', shortDescription: 'Author portable profiles and integrate workflow renderers.', category: 'Productivity', capabilities: ['Read'] } },
    '.cursor-plugin/plugin.json': { name, ...common, skills: './skills/', mcpServers: './.cursor-plugin/mcp.json' },
    '.cursor-plugin/mcp.json': { mcpServers: { 'beehexa-workflow-designer': { type: 'stdio', ...server } } },
    'plugin.json': { name, ...common, skills: './skills/', mcpServers: './.mcp.json' },
    'gemini-extension.json': { name, version, description, mcpServers },
    'openclaw.plugin.json': { id: name, name: 'Workflow Designer', description, version, skills: ['./skills'], configSchema: { type: 'object', additionalProperties: false, properties: {} } },
  };
  for (const [file, value] of Object.entries(manifests)) {
    const path = join(root, file);
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, JSON.stringify(value, null, 2) + '\n');
  }
}
