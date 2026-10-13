<!-- Canonical source: bwd://docs/troubleshooting; section 46 -->
### `DESIGNER_HOST_REGISTRATION_INVALID`

**Symptom:** A host registration is incomplete, malformed, duplicated internally, or exceeds a fixed declaration limit, so it was rejected.

**Cause:** register received a malformed registration snapshot, or activate received a malformed activation. Registrations require own data properties, non-empty host/route/adapter and action text, safe-integer protocol versions, a handshake function, dense unique capability/action arrays capped at 128, and callable action handlers; activations require non-empty hostId, routeId, adapterId and a safe-integer protocolVersion. Accessors or reflection failures are rejected rather than invoked.

**What to change:** Pass ordinary own data properties with non-empty hostId, routeId, and adapter.id; safe-integer registration/adapter protocol versions; a handshake function; at most HOST_REGISTRATION_MAX_CAPABILITIES unique non-empty capabilities; and at most HOST_REGISTRATION_MAX_BUSINESS_ACTIONS actions with unique non-empty ids, labels, required capabilities, and handler functions. For activation, supply the four required well-typed identity fields instead of retrying the malformed value.

**Related Guidelines topic:** [`host-integration`](bwd://topic/host-integration)

<a id="troubleshooting-designer-host-registration-missing"></a>
