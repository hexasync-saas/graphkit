---
name: workflow-designer-styling
description: "Customize Workflow Designer semantic tokens, themes, shapes, node styles, content slots and style precedence."
---

# workflow-designer-styling

## Workflow

1. Read global styling and the vocabulary reference to choose supported tokens, style regions and value types.
2. Separate global theme policy from node overrides and host instance styles.
3. Read content override precedence before introducing a custom renderer component or inline content.
4. Verify supported renderer reach and render both matched and fallback nodes; do not invent CSS or profile fields.

## Canonical references

- [Designing global styles for nodes and arrows](references/global-styling-01.md): Use semantic theme tokens and named region overlays, with exact inheritance and current renderer reach.
- [Overriding styles and content](references/styles-and-content-overrides-01.md): Explains node anatomy, content slots, host instance styles, and safe content precedence.
- [Authoring vocabulary reference](references/authoring-vocabulary-reference-01.md): Generated closed lists for tokens, style regions and properties, rule fields, content slots, and precedence.
- [The Designer Profile contract](references/designer-profile-contract-01.md): Describes the versioned, validated, portable profile and its public schema and YAML boundaries.

Read only the relevant sections from [the complete reference index](references/INDEX.md). These files are generated from @beehexa/workflow-designer-docs, not from unrelated integration-domain documentation. Skills work without MCP, an extension or a playground. If MCP is available, discover its current tools and resources before calling them; do not infer syntax.
