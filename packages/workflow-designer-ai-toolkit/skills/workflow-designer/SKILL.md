---
name: workflow-designer
description: "Choose Workflow Designer packages, explain portable profile and rendering responsibilities, or get a first workflow rendering working without installing unrelated tools."
---

# workflow-designer

## Workflow

1. Identify the host framework and the requested surface before selecting packages.
2. Read the package-selection reference and quickstart. Install only the packages the application needs; skills do not require MCP or the playground.
3. Keep workflow data, portable profile policy, compiled scene, renderer adapter and host integration separate.
4. Use the canonical example closest to the requested host, then exercise a real workflow render.

## Canonical references

- [What the Workflow Designer is](references/overview-01.md): A renderer-neutral profile compiler with Vue, React, and standards-DOM presentation adapters.
- [Package selection and per-package reference](references/package-selection-reference-01.md): Maps every Workflow Designer package to one role and the exact public facts needed to choose a single starting surface.
- [Quickstart — first workflow rendering](references/quickstart-01.md): Copy one TypeScript ESM browser entry that compiles the shipped starter profile and mounts one read-only Vanilla workflow.
- [Workflow Designer best practices](references/best-practices-01.md): Lists reviewed practices for contracts, profile validation and migration, theming, content, embedding lifecycle, diagnosis, MCP discovery, and client routes, each linked to its defining document.

Read only the relevant sections from [the complete reference index](references/INDEX.md). These files are generated from @beehexa/workflow-designer-docs, not from unrelated integration-domain documentation. Skills work without MCP, an extension or a playground. If MCP is available, discover its current tools and resources before calling them; do not infer syntax.
