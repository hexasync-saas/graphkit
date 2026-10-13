<!-- Canonical source: bwd://docs/troubleshooting; section 47 -->
### `DESIGNER_HOST_REGISTRATION_MISSING`

**Symptom:** No host owns the exact route being activated; register that host and route explicitly before activation.

**Cause:** activate found no stored registration for the exact activation.hostId and activation.routeId pair. Registry construction installs no globals or routes, and a disposed owned registration is removed.

**What to change:** Register one valid owner for the exact hostId and routeId before activation and retain its OwnedHostRegistration instead of disposing it. If the desired owner uses a different host or route, change the activation to that exact registered pair; the registry does not infer or fall back to another route.

**Related Guidelines topic:** [`host-integration`](bwd://topic/host-integration)

<a id="troubleshooting-designer-host-registration-duplicate"></a>
