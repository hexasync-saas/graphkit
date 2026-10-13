<!-- Canonical source: bwd://docs/troubleshooting; section 50 -->
### `DESIGNER_HOST_REGISTRATION_HANDSHAKE_FAILED`

**Symptom:** The adapter did not acknowledge the exact host, route, adapter, and protocol requested, so the route stayed inactive.

**Cause:** The selected adapter's handshake threw/rejected, or its fulfilled value did not acknowledge the exact requested hostId, routeId, adapterId, and HOST_REGISTRATION_PROTOCOL_VERSION as own data values.

**What to change:** Fix the registered adapter handshake to fulfill with an acknowledgement containing the exact request hostId, routeId, adapterId, and protocolVersion, and fix the underlying transport error if it rejects. Do not grant authority from a partial, cross-route, cross-host, cross-adapter, or cross-version acknowledgement.

**Related Guidelines topic:** [`host-integration`](bwd://topic/host-integration)

<a id="troubleshooting-designer-host-registration-inactive"></a>
