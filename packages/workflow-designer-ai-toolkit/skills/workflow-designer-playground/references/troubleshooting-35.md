<!-- Canonical source: bwd://docs/troubleshooting; section 35 -->
### `DESIGNER_MCP_CLIENT_CONFIG_INVALID`

**Symptom:** The connection settings found for your editor are invalid or unsafe to use, so they were not accepted.

**Cause:** MCP registration generation, installation, or Doctor rejected configuration data that it cannot safely trust: invalid or oversized client/launch metadata, a launch descriptor outside the package-owned allow-list, a non-installable registration, a non-absolute target or invalid expected hash, malformed/unsafe JSON or TOML, a type collision, a symlink/non-canonical target, a missing or mismatched installed entry, or a configured value over the fixed byte, depth, or item limits. The producer records the narrower condition in safeDetails.reason.

**What to change:** Use safeDetails.reason to correct the rejected boundary. Generate the registration with generateWorkflowDesignerMcpRegistration for an evidence-backed exact client version and one of resolveWorkflowDesignerMcpLaunchDescriptor's package-owned launch modes; install only a supported non-stdio-descriptor registration at an explicit absolute, canonical, symlink-free target. Repair malformed JSON/TOML or table/entry type collisions, remove duplicate JSON keys, NUL/accessor/credential-shaped or over-limit launch data, and make the existing beehexa-workflow-designer entry exactly match the generated descriptor before running Doctor again.

**Related Guidelines topic:** [`host-integration`](bwd://topic/host-integration)

<a id="troubleshooting-designer-mcp-client-config-stale"></a>
