<!-- Canonical source: bwd://docs/vscode-intellisense-mcp; section 4 -->
## Extension settings

| Boundary | State |
| --- | --- |
| Source `contributes.configuration` | Absent |
| Extension-owned settings to tune | None |
| Command-managed editor/YAML settings | Supported |

Commands such as **Install IntelliSense Pack** may write or manage editor and YAML settings; the absent extension-owned configuration contribution does not deny those command-managed settings or settings supplied by VS Code itself.

