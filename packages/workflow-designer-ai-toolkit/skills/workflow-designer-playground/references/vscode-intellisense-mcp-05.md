<!-- Canonical source: bwd://docs/vscode-intellisense-mcp; section 5 -->
## MCP provider contribution

| Provider ID | Label |
| --- | --- |
| `beehexa.workflowDesignerMcp` | Beehexa Workflow Designer MCP Server |

| Runtime | Registration timing | Registration outcome | Definition timing | Definition eligibility |
| --- | --- | --- | --- | --- |
| Node extension host | Eager at startup | Exactly one provider only when the post-1.90 MCP API is available and registration succeeds | Lazy after VS Code requests definitions | One definition per eligible `file:` workspace; none for no workspace or virtual-only roots |
| Browser extension host | Not applicable | No Node-only provider registered | Not applicable | No native definitions |

| Contribution boundary | State |
| --- | --- |
| Manifest contribution | One extension-owned provider record |
| Provider availability | Conditional |
| Browser provider registration | Absent |
| Provider-specific activation event | Absent |
| Registration and definition availability | Distinct |

