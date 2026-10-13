<!-- Canonical source: bwd://docs/vscode-intellisense-mcp; section 7 -->
## Command groups

Every command is registered, but palette visibility and invocation outcomes follow these gates.

- **Process-gated commands** (`beehexa.workflowDesigner.canRunProcesses`): **Beehexa Workflow Designer: Start Playground**; **Beehexa Workflow Designer: Stop Playground**; **Beehexa Workflow Designer: Open Playground**; **Beehexa Workflow Designer: Install MCP Knowledge Base**; **Beehexa Workflow Designer: Run MCP Doctor**.
- **Workspace-filesystem-gated commands** (`beehexa.workflowDesigner.canUseWorkspaceFs`): **Beehexa Workflow Designer: Validate Profile**; **Beehexa Workflow Designer: Import Profile**; **Beehexa Workflow Designer: Export Profile**; **Beehexa Workflow Designer: Reload Profile**; **Beehexa Workflow Designer: Open Profile Folder**; **Beehexa Workflow Designer: Install IntelliSense Pack**.
- **Ungated commands**: **Beehexa Workflow Designer: Open Guidelines**; **Beehexa Workflow Designer: Show Status**.

An incompatible embedded release cohort fails every capability key closed with `DESIGNER_RELEASE_COHORT_INCOMPATIBLE`; only Show Status remains actionable. Show Status reports compatibility, component/protocol/BOM versions, diagnostics, and folder facts. It does not render this capability matrix.

