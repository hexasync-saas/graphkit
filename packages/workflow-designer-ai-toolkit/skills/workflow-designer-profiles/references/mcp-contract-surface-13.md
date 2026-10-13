<!-- Canonical source: bwd://docs/mcp-contract-surface; section 13 -->
## Doctor report interpretation

The configuration CLI runs the out-of-session Doctor against a saved, trusted registration. It resolves and launches one child, initializes it, probes the live contract and workspace, and closes that same child. The `bwd_doctor` tool instead reports only evidence available inside an already-running server: it does not read client configuration, compile a trace through another child, or observe its own shutdown.

External reports produced after configuration preflight and initialized in-session reports with client metadata always return all thirteen checks in the source order below. A preflight rejection returns no Doctor report, and a tool call without initialized client metadata returns an error rather than a check list. In a report, a measured failure is `fail`; a prerequisite-blocked or unavailable observation is `could-not-measure`, never a pass. Any `fail` makes the report `unhealthy`; otherwise any `could-not-measure` makes it `could-not-measure`; only thirteen passes make it `healthy`.

