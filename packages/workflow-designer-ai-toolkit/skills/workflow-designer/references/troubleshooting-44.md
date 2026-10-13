<!-- Canonical source: bwd://docs/troubleshooting; section 44 -->
### `DESIGNER_PROTOCOL_VERSION_UNSUPPORTED`

**Symptom:** A host and the designer disagree on the version they speak, so that connection cannot be used.

**Cause:** Profile compilation found a host registration whose registration.protocolVersion or adapter.protocolVersion is not exactly DESIGNER_COMPILER_PROTOCOL_VERSION. Each mismatched registration produces a compatibility diagnostic naming its input index, host, route, adapter, and both observed versions.

**What to change:** Change both the host registration's protocolVersion and its adapter.protocolVersion to the exported DESIGNER_COMPILER_PROTOCOL_VERSION, or use an adapter/host package built for that version. Do not add a fallback or continue with the incompatible registration; compilation intentionally reports it as unsupported.

**Related Guidelines topic:** [`host-integration`](bwd://topic/host-integration)

<a id="troubleshooting-designer-release-cohort-incompatible"></a>
