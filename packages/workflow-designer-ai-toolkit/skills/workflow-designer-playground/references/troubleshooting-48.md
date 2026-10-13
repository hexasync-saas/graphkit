<!-- Canonical source: bwd://docs/troubleshooting; section 48 -->
### `DESIGNER_HOST_REGISTRATION_DUPLICATE`

**Symptom:** More than one registration claimed the same host and route, so the route was kept inactive until its ownership is unambiguous.

**Cause:** A second registration claimed an existing hostId/routeId pair. The registry marks the original registration conflicted, revokes its leases and pending activations, rejects the second registration, and keeps activation of that pair closed while the conflicted original remains stored.

**What to change:** Dispose the original conflicted OwnedHostRegistration, choose the single intended owner, and register that owner once for the hostId/routeId pair before activating it. Renaming an adapter does not resolve duplicate route ownership; remove the duplicate route claim.

**Related Guidelines topic:** [`host-integration`](bwd://topic/host-integration)

<a id="troubleshooting-designer-host-registration-protocol-incompatible"></a>
