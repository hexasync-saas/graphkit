# `@beehexa/workflow-designer-ai-toolkit`

Workflow Designer agent skills, plugin manifests and an explicit client-configuration installer. Use it without the Workflow Designer extension, MCP server, playground or HexaSync Templates. Skills contain local canonical references and profile examples generated from the same Designer documentation used by MCP and Guidelines.

## Install a local artifact

Build the Graphkit workspaces before packing:

```sh
corepack yarn build:packages
corepack yarn workspace @beehexa/workflow-designer-ai-toolkit pack \
  --out /absolute/path/workflow-designer-ai-toolkit.tgz
```

In an unrelated consumer directory, install that archive or invoke its executable directly:

```sh
npm install --ignore-scripts /absolute/path/workflow-designer-ai-toolkit.tgz
npx --yes --package=/absolute/path/workflow-designer-ai-toolkit.tgz \
  workflow-designer-ai-toolkit --help
```

The CLI requires Node `>=20.9`; its packed runtime has no Designer workspace dependency. The package is CLI-only: `exports: {}` deliberately exposes no JavaScript library API. No registry or Marketplace publication is required for these local routes.

## Choose skills, MCP or both

Scope defaults to **user**. Set `--scope project` to target the current directory rather than user settings. Client selection accepts repeated flags, comma-separated IDs or `all`:

`claude`, `codex`, `cursor`, `antigravity`, `pi`, `openclaw`, `vscode`.

```sh
# Preview: no skills or configuration files are written.
workflow-designer-ai-toolkit install --client claude,codex \
  --scope project --skills-only --dry-run

# Local guidance only; no MCP registration or playground installation.
workflow-designer-ai-toolkit install --client claude,codex \
  --scope project --skills-only

# MCP only, using the independently packed self-contained server.
workflow-designer-ai-toolkit install --client codex --scope project \
  --mcp-only --mcp-package=/absolute/path/workflow-designer-mcp.tgz

# Both surfaces, with an explicit local server package.
workflow-designer-ai-toolkit install --client claude --scope project \
  --mcp-package=/absolute/path/workflow-designer-mcp.tgz

workflow-designer-ai-toolkit list --client claude,codex --scope project
workflow-designer-ai-toolkit update --client claude,codex --scope project \
  --mcp-package=/absolute/path/workflow-designer-mcp.tgz
workflow-designer-ai-toolkit uninstall --client claude,codex --scope project
```

`update` refreshes existing installations; it does not silently add a new client installation. Uninstall removes the toolkit's named skill directories and server entry, not unrelated skills, servers or settings. Reinstalling unchanged skills preserves file bytes and mtimes; unchanged configuration is not rewritten. Config writes preserve unrelated JSON/JSONC/TOML content, check the before-image and retain a backup when replacing existing configuration.

Claude/OpenClaw may use their own installed CLI to manage MCP. Add `--no-cli` to use the preserving file editor instead. OpenClaw has no project-scope MCP configuration; use user scope for its MCP route. Client configuration support is not a claim that every client/platform/version has been runtime-qualified.

Without `--mcp-package` or `--mcp-command`, the MCP route selects the package's registry spec. Registry availability is not asserted here: use an absolute local archive for development or offline first-party installation. The archive is executed as `npx --yes --package=<archive> workflow-designer-mcp`, never as a bare executable tarball. Remaining declared third-party server dependencies may need an npm cache or registry connection.

`--mcp-command=/absolute/bundled/stdio.js` selects a built local server entry launched with `node` on PATH. It excludes `--mcp-package`. `--skills-only` and `--mcp-only` also exclude each other.

## Skills and local references

- `workflow-designer`: package selection and first rendering.
- `workflow-designer-profiles`: portable profile YAML, validation and import/export.
- `workflow-designer-styling`: themes, tokens, shapes and content precedence.
- `workflow-designer-embedding`: React, Vue and vanilla host lifecycle.
- `workflow-designer-rules`: node matching, priorities and connectivity.
- `workflow-designer-troubleshooting`: canonical diagnostics and corrections.
- `workflow-designer-mcp`: current MCP tools/resources and independent setup.
- `workflow-designer-playground`: optional interactive authoring and preview.

Each skill ships `SKILL.md`, a sectioned `references/INDEX.md`, canonical chapter content and profile examples. Read relevant sections instead of loading every reference. Local documentation works without MCP. Model-provider login is only needed when running the agent itself, not when copying skills or launching the MCP server.

## Local plugin bundles

The archive includes Claude, Codex and Cursor plugin manifests, a common plugin manifest, Gemini extension metadata, an OpenClaw declarative skill manifest and pi skills-package metadata. Host plugin loading remains host-owned; the installer is the direct skills/MCP route. OpenClaw metadata declares skills, not a fabricated runtime plugin module.

For a local Claude plugin, unpack into a consumer-owned directory and explicitly configure its optional MCP entry before loading it:

```sh
mkdir toolkit-plugin
tar -xzf /absolute/path/workflow-designer-ai-toolkit.tgz -C toolkit-plugin
cd toolkit-plugin/package
node dist/cli.js install --client claude --scope project --mcp-only --no-cli \
  --mcp-package=/absolute/path/workflow-designer-mcp.tgz
claude --plugin-dir "$PWD" -p "Use the Workflow Designer profile skill to explain profile authoring."
```

This modifies the unpacked bundle's `.mcp.json`, not a global client file. If you want no MCP, remove the optional server configuration from your unpacked plugin copy, or choose the installer’s `--skills-only` route. For other plugin hosts, use their normal local-plugin loader and explicitly configure the shipped host MCP manifest when selecting a local archive; do not assume a registry default is a local artifact.

## Dedicated extension integration

The own Workflow Designer VSIX bundles this installer and its generated skills. **Install AI Toolkit** displays a dry-run preview and requires explicit apply consent. It does not edit global agent settings during activation. When the extension supplies VS Code's MCP server, the toolkit skips duplicate VS Code registration; standalone CLI callers can state that explicitly with `--vscode-extension`.

The extension's bundled server, standalone MCP and standalone playground are separate installation surfaces. This toolkit never installs the playground or an unrelated extension.

## License and support

Read the artifact-local `LICENSE` and `THIRD-PARTY-NOTICES`. Extracted Designer commercial terms, previously granted rights and the Graphkit repository's pre-existing root MIT grant remain distinct. Calendar package versions do not certify a client configuration or create an SLA. No external approval, publication, PR or production rollout is needed to use these locally built artifacts.
