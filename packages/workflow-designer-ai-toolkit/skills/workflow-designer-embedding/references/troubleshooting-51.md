<!-- Canonical source: bwd://docs/troubleshooting; section 51 -->
### `DESIGNER_HOST_REGISTRATION_INACTIVE`

**Symptom:** The registration or registry was disposed or changed while activation was pending, so no authority was granted.

**Cause:** The registry was already disposed when register/activate was called, or the selected registration lost ownership while its handshake was pending because its handle or registry was disposed, it became conflicted, or it was replaced/removed. The same stale state is checked again after handshake fulfillment before any lease is granted.

**What to change:** Do not reuse a disposed registry or registration handle. Create/retain a live registry, register exactly one current owner, wait for activation to finish without disposing or replacing that owner, and use only the returned lease while lease.isActive() remains true. A pending activation cancelled by disposal/conflict cannot be resumed; start a new activation against the fresh live registration.

**Related Guidelines topic:** [`host-integration`](bwd://topic/host-integration)


<a id="troubleshooting-topic-import-export"></a>
