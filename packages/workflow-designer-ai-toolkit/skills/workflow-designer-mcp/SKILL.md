---
name: workflow-designer-mcp
description: "Configure or use the independent Workflow Designer MCP knowledge server, its canonical resources, tools and prompts in supported AI clients."
---

# workflow-designer-mcp

## Workflow

1. Read the current MCP contract surface for exact advertised resource URIs, tool names and input contracts.
2. For offline or skills-only work, read the local canonical references directly; MCP is optional.
3. For client setup use workflow-designer-ai-toolkit install --client <id> --scope user|project --mcp-only --dry-run, then explicitly apply it.
4. For local verification use --mcp-package=/absolute/self-contained-server.tgz, or --mcp-command=/absolute/bundled/stdio.js. Never install the playground just to use MCP.
5. VS Code with the Workflow Designer extension already has a provider; do not register a duplicate server.

## Canonical references

- [Current MCP contract surface](references/mcp-contract-surface-01.md): Enumerates the reviewed current server identity, resources, tools, prompts, examples, protocol revisions, packaged executables, and client compatibility with exact evidence admission.
- [The VS Code extension, IntelliSense, and MCP](references/vscode-intellisense-mcp-01.md): Compares extension-host capabilities, command gates, YAML language support, and local MCP routes.
- [Workflow Designer best practices](references/best-practices-01.md): Lists reviewed practices for contracts, profile validation and migration, theming, content, embedding lifecycle, diagnosis, MCP discovery, and client routes, each linked to its defining document.

Read only the relevant sections from [the complete reference index](references/INDEX.md). These files are generated from @beehexa/workflow-designer-docs, not from unrelated integration-domain documentation. Skills work without MCP, an extension or a playground. If MCP is available, discover its current tools and resources before calling them; do not infer syntax.
