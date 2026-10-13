<!-- Canonical source: bwd://docs/vscode-intellisense-mcp; section 8 -->
## Profile folders and IntelliSense

URI scheme does not determine writability. A profile folder can be local, remote, or virtual and still depends on its filesystem provider and workspace trust. Read-only or untrusted folders can be opened and validated. The programmatic export-without-target path can also produce YAML in memory; the Export Profile palette command requires a selected writable destination. Import, reload, and other session-mutating operations report the established no-session or unavailable result until a writable trusted session exists. Virtual-filesystem writability and successful browser conflict overwrite are provider-specific and unmeasured.

