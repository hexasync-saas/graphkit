---
name: workflow-designer-rules
description: "Configure Workflow Designer node matching, priorities, type resolution, fallback shapes and connectivity/arrow rules."
---

# workflow-designer-rules

## Workflow

1. Read node rule matching fields and rule precedence from the profile contract and vocabulary.
2. Keep authored workflow step types distinct from renderer node types and use canonical type resolution.
3. Read connectivity rule fields, endpoint matching and arrow/marker constraints before changing edges.
4. Exercise a matching rule, a competing rule and a fallback; check diagnostics rather than silently dropping edges.

## Canonical references

- [The Designer Profile contract](references/designer-profile-contract-01.md): Describes the versioned, validated, portable profile and its public schema and YAML boundaries.
- [Authoring vocabulary reference](references/authoring-vocabulary-reference-01.md): Generated closed lists for tokens, style regions and properties, rule fields, content slots, and precedence.
- [Workflow Designer examples](references/examples-01.md): Catalogues the ten validated profile examples with their topics and prompt recipes, links the complete mount examples, and shows one example retrieval call.
- [Diagnostics reference](references/diagnostics-reference-01.md): Generated versioned catalogue grouped by all canonical topics, with plain-language meanings and stable direct code links.

Read only the relevant sections from [the complete reference index](references/INDEX.md). These files are generated from @beehexa/workflow-designer-docs, not from unrelated integration-domain documentation. Skills work without MCP, an extension or a playground. If MCP is available, discover its current tools and resources before calling them; do not infer syntax.
