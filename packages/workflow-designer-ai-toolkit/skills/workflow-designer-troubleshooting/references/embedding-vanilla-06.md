<!-- Canonical source: bwd://docs/embedding-vanilla; section 6 -->
### Lookup and disposal

`lookup(hostId, routeId)` returns frozen metadata or `undefined`; it exposes no handshake, handler or action authority. Metadata can still exist for a conflicted or unsupported route, so lookup is not proof of successful activation. Only an active lease authorizes actions. `lease.isActive()`, `lease.getBusinessActions()` and `lease.subscribe(listener)` let the surface observe revocation. Subscriptions report revocation, not an initial snapshot; a throwing observer does not prevent other observers from receiving it.

Disposing a subscription removes its observer. Disposing a lease revokes only that lease (registration remains and may activate again). Disposing the successful registration removes its lookup metadata, revokes every owned lease and cancels pending activation promptly, even if its handshake never settles. Disposing the registry revokes everything and permanently refuses registration/activation. All disposal is idempotent. Revoked leases return no actions; an action cached before revocation throws `Host registration action is inactive or revoked.` rather than invoking consumer code. That local invocation error is not a seventh registry diagnostic.

