<!-- Canonical source: bwd://docs/embedding-vanilla; section 5 -->
### Activation and duplicate policy

`register` returns `{ ok: true, registration }` or `{ ok: false, diagnostic: { code } }`. It does not grant action authority. `activate({ hostId, routeId, adapterId, protocolVersion })` returns a Promise of an active lease or the same diagnostic shape. The adapter receives a frozen exact four-field identity and must acknowledge all four as own data properties, synchronously or asynchronously. There is no handshake timeout: a pending adapter remains pending until it settles or ownership is revoked. The consumer decides when its adapter is actually ready; acknowledgement alone does not mount a renderer or persist data.

A second valid registration for the same host/route returns `DESIGNER_HOST_REGISTRATION_DUPLICATE`, marks the existing route conflicted and immediately revokes its leases and pending activations. First-wins and last-wins are both forbidden. Disposing the rejected attempt is not a recovery option because it owns no handle. Dispose the original successful registration, then explicitly register and activate the chosen owner again. Other routes are unaffected. A duplicate while a handshake is pending resolves that activation as `DESIGNER_HOST_REGISTRATION_INACTIVE`.

