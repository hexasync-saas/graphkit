# Changelog

## Unreleased — Graphkit standalone extraction

- Add independently packaged `workflow-designer-ai-toolkit` CLI with install, update, list and uninstall commands.
- Generate eight Designer skills, sectioned local references and canonical profile examples from the owned documentation package.
- Ship native/plugin metadata separately from the optional standalone MCP server; expose no JavaScript library exports for this CLI-only package.
- Support user/project scopes, skills-only/MCP-only selection, dry-run preview and explicit local MCP archives or bundled JavaScript entries.
- Preserve unrelated client configuration and avoid duplicate VS Code MCP registration when the own extension provides it.
- Bundle the same installer and skills with the dedicated Workflow Designer extension behind explicit preview/apply consent; no global configuration changes on activation.
- Keep publication, deployment, PR creation/merge, production qualification and reviewer approvals outside the functional installation contract.
