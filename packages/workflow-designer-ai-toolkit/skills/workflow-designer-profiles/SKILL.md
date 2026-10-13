---
name: workflow-designer-profiles
description: "Author, validate, import or export Workflow Designer profile YAML, schemas, layout, themes and portable configuration."
---

# workflow-designer-profiles

## Workflow

1. Read the profile contract and closed authoring vocabulary before adding fields.
2. Start with a canonical profile example; preserve schemaVersion and distinguish source profile from compiled profile.
3. Check the exact schema path, type, limits and precedence rather than inferring them from YAML in the workspace.
4. Validate with the profile package or an available MCP validation tool; report diagnostic codes and change only implicated fields.

## Canonical references

- [The Designer Profile contract](references/designer-profile-contract-01.md): Describes the versioned, validated, portable profile and its public schema and YAML boundaries.
- [Authoring vocabulary reference](references/authoring-vocabulary-reference-01.md): Generated closed lists for tokens, style regions and properties, rule fields, content slots, and precedence.
- [Workflow Designer examples](references/examples-01.md): Catalogues the ten validated profile examples with their topics and prompt recipes, links the complete mount examples, and shows one example retrieval call.
- [Workflow Designer best practices](references/best-practices-01.md): Lists reviewed practices for contracts, profile validation and migration, theming, content, embedding lifecycle, diagnosis, MCP discovery, and client routes, each linked to its defining document.

Read only the relevant sections from [the complete reference index](references/INDEX.md). These files are generated from @beehexa/workflow-designer-docs, not from unrelated integration-domain documentation. Skills work without MCP, an extension or a playground. If MCP is available, discover its current tools and resources before calling them; do not infer syntax.
