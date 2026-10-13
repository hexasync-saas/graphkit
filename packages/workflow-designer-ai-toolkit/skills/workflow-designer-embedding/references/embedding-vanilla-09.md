<!-- Canonical source: bwd://docs/embedding-vanilla; section 9 -->
### Every registration failure

Registry failures contain only the stable code, not arbitrary thrown adapter data. Check `ok` before reading `registration` or `lease`.

| Code | Trigger / precedence | Consumer recovery |
| --- | --- | --- |
| `DESIGNER_HOST_REGISTRATION_INVALID` | Malformed registration/activation, accessor/inherited declaration, duplicate internal capability/action or exceeded declaration limit. | Supply own data properties, nonblank exact identities, unique bounded lists and callable handshake/handlers. |
| `DESIGNER_HOST_REGISTRATION_MISSING` | Valid activation has no exact host/route owner. | Register the intended tuple in this same registry before activating. |
| `DESIGNER_HOST_REGISTRATION_DUPLICATE` | A second valid declaration claims an owned tuple, or activation targets its now-conflicted route. Checked before protocol compatibility. | Dispose the original successful owner, then register and activate exactly one chosen adapter. |
| `DESIGNER_HOST_REGISTRATION_PROTOCOL_INCOMPATIBLE` | Registration, adapter or activation protocol is not 1, or activation names the wrong adapter. No handshake runs. | Align all three protocol values and the exact adapter ID; dispose/re-register changed declarations. |
| `DESIGNER_HOST_REGISTRATION_HANDSHAKE_FAILED` | Handshake throws/rejects or acknowledgement lacks any exact own-data identity field. | Make the owned adapter ready and return the exact frozen request identity as data; retry activation only while ownership remains. |
| `DESIGNER_HOST_REGISTRATION_INACTIVE` | Registry already disposed, or ownership is disposed/conflicted/replaced while handshake is pending or acknowledgement is checked. Revocation wins over handshake failure. | For a live registry, register a current owner and activate anew; a disposed registry needs a new registry. Never reuse a revoked lease. |

The same codes have direct entries in the [diagnostic reference](diagnostics-reference-01.md) and [troubleshooting](troubleshooting-01.md). This contract adds no adoption probe or privileged consumer route.

