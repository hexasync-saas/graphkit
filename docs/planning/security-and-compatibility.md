# Security and Compatibility

## JSONata

Advanced expressions are untrusted. Profile validates inert declarations; core alone owns an unexported Node-worker evaluator and exact `jsonata@2.2.2` dependency. One parent deadline remains active through startup, evaluation, successful termination, and reaping. V8 managed heap is capped at 48 MiB old plus 16 MiB young, snapshot and transported output bytes are separately bounded, and no host/custom function, external binary allocation, process, filesystem, network, environment, secret, or bridge capability is exposed. Browser/no-Node hosts fail closed with `DESIGNER_JSONATA_RUNTIME_UNAVAILABLE` rather than evaluating on the main thread. Aggregate output truncation preserves exact evaluation/rule/declaration provenance through a compact marker and parent-side failure synthesis.

## Portable styling and content

YAML accepts inert tokens and approved style properties, not raw stylesheet blocks, scripts, HTML, component definitions, or callbacks. Imported icon/image references are validated and export warns before including sample data that resembles credentials. Trusted framework components and CSS classes remain code-side registrations.

## MCP

Every baseline tool result is one `text` content part plus `isError`. JSON intended for machines is serialized inside text. Structured content, resource links, embedded resources, images, and audio are disabled until a named client profile proves them safe. File-mutating tools are outside the default surface; future writes require an explicit target and human confirmation.

The compatibility matrix certifies concrete hosts rather than model names: VS Code/Copilot, Cursor, Claude Code/Desktop, Codex, Windsurf, Antigravity when its MCP contract is available, and generic stdio clients. Grok or another model is compatible only through a certified MCP host.

Raw protocol verification covers initialize, tool listing/calls, resource listing/reads, prompt listing, errors, and shutdown. Client smoke tests record exact client and server versions.

## Local files

Directory selection requires user action and permission. Restored browser handles recheck permission. Writes compare the loaded hash with current content and stop on stale state. Folder read/write mode visibly warns about destructive changes and recommends a committed or backed-up worktree. External changes never overwrite dirty playground state automatically.

## Remote VS Code/Coder

The extension prefers `extensionKind: ["workspace"]`, binds playground service only to loopback, uses an ephemeral port and session token, and opens through VS Code URI forwarding. Packaged synchronized assets are used instead of runtime downloads. Installation is verified in the remote extension host, not inferred from local installation.

## Browser bundles

Browser bundle compatibility is fail-closed at the shared `chrome102` floor. Every emitted browser output is inspected through its esbuild metafile so transitive workspace and third-party inputs are covered. Unsupported exact APIs fail the build with the output, API, landing Chrome version, input file, and source line; ambiguous ordinary method names remain visible review advisories. The build does not treat `target` as a polyfill and does not raise the floor to bypass a finding. Syntax lowering, Node-builtin exclusion, real-browser qualification, and runtime-API compatibility remain independent checks.
