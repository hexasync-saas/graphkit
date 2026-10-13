<!-- Canonical source: bwd://docs/embedding-vanilla; section 4 -->
### Identity, capabilities and versions

- `hostId` and `routeId` are nonblank exact strings supplied by the consumer. Their tuple owns one route; there is no path matching, URL normalization, trimming, directory discovery or default host. `adapter.id` identifies the consumer adapter; activation must name it exactly.
- `HOST_REGISTRATION_PROTOCOL_VERSION` is `1`. Registration, adapter and activation must all use that version. Unsupported integer versions can register as metadata, but activation refuses before handshake. This protocol is independent of package versions, the compiler protocol and MCP's protocol revision.
- `adapter.capabilities` is a unique list of nonblank opaque strings (maximum `HOST_REGISTRATION_MAX_CAPABILITIES = 128`). There is no separate numeric capability-version field or built-in step-edit permission. A consumer versions its own agreed capability names, as `consumer.step-edit.v1` does below; names are not parsed or upgraded by Designer.
- `businessActions` is optional (maximum `HOST_REGISTRATION_MAX_BUSINESS_ACTIONS = 128`); each action has a unique nonblank `id`, nonblank `label`, exact `requiredCapability` and trusted `handler`. Only actions whose required capability is declared appear on the active lease. Registration snapshots declarations; changing the original arrays later grants nothing.
- Declaration fields and acknowledgement identity fields must be own data properties. Inherited fields, accessors, sparse lists, duplicate capabilities/actions and malformed declarations are refused without executing accessors. `trustedSource`, when provided, is an opaque caller-owned reference, not a deep-frozen clone or a sandbox.

