---
name: workflow-designer-embedding
description: "Integrate Workflow Designer in React, Vue or vanilla DOM hosts with lifecycle, compilation, renderer registration and updates."
---

# workflow-designer-embedding

## Workflow

1. Select the single framework-specific embedding chapter matching the application.
2. Use its complete example and peer dependencies; compile workflow/profile/design through the public core API.
3. Register the matching renderer capabilities and preserve the documented mount/update/dispose lifecycle.
4. Prove initial rendering and subsequent updates in the actual host; dispose the renderer on unmount.

## Canonical references

- [Embedding in React](references/embedding-react-01.md): Compile and mount a controlled ReactWorkflowRenderer while keeping scene, design, registrations, and teardown host-owned.
- [Embedding in Vue](references/embedding-vue-01.md): Compile and mount a controlled VueWorkflowRenderer while keeping scene, design, registrations, and teardown host-owned.
- [Embedding with vanilla DOM](references/embedding-vanilla-01.md): Compile and mount a controlled standards-DOM renderer while keeping scene, design, registrations, and teardown host-owned.
- [Quickstart — first workflow rendering](references/quickstart-01.md): Copy one TypeScript ESM browser entry that compiles the shipped starter profile and mounts one read-only Vanilla workflow.

Read only the relevant sections from [the complete reference index](references/INDEX.md). These files are generated from @beehexa/workflow-designer-docs, not from unrelated integration-domain documentation. Skills work without MCP, an extension or a playground. If MCP is available, discover its current tools and resources before calling them; do not infer syntax.
