---
name: workflow-designer-playground
description: "Use the optional Workflow Designer playground for interactive profile authoring, import/export and local preview, without coupling it to skills or MCP."
---

# workflow-designer-playground

## Workflow

1. Read the playground chapter and decide whether interactive authoring is actually required.
2. Keep playground preview state separate from portable profile persistence and source workflow data.
3. Follow the documented import/export and profile validation workflow; check host filesystem and trust capabilities before saving.
4. Prove the visible preview and resulting saved or exported profile. The playground is optional and is never installed by this toolkit.

## Canonical references

- [The playground](references/playground-01.md): Runs a standalone authoring application independently of the extension, alongside the extension folder-preview bridge and embeddable library.
- [The Designer Profile contract](references/designer-profile-contract-01.md): Describes the versioned, validated, portable profile and its public schema and YAML boundaries.
- [Troubleshooting](references/troubleshooting-01.md): Resolve catalogue diagnostics and named non-code failures through one code, topic, and symptom representation.

Read only the relevant sections from [the complete reference index](references/INDEX.md). These files are generated from @beehexa/workflow-designer-docs, not from unrelated integration-domain documentation. Skills work without MCP, an extension or a playground. If MCP is available, discover its current tools and resources before calling them; do not infer syntax.
