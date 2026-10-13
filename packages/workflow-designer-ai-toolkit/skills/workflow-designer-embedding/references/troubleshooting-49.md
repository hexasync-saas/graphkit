<!-- Canonical source: bwd://docs/troubleshooting; section 49 -->
### `DESIGNER_HOST_REGISTRATION_PROTOCOL_INCOMPATIBLE`

**Symptom:** The registration, adapter, or activation uses an unsupported protocol or does not name the declared adapter, so the route stayed inactive.

**Cause:** Activation found the route, but the registration protocol, adapter protocol, or requested activation protocol is not HOST_REGISTRATION_PROTOCOL_VERSION, or activation.adapterId does not exactly equal the registered adapter id. The handshake is not called in this state.

**What to change:** Use a registration and adapter built for HOST_REGISTRATION_PROTOCOL_VERSION, and activate with that same version and the exact registered adapter.id. Replace the incompatible adapter/registration rather than retrying; no handshake can override these identity checks.

**Related Guidelines topic:** [`host-integration`](bwd://topic/host-integration)

<a id="troubleshooting-designer-host-registration-handshake-failed"></a>
