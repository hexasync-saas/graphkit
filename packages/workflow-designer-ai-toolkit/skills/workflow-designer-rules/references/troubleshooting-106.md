<!-- Canonical source: bwd://docs/troubleshooting; section 106 -->
### `ROUTING_SHAPE_UNSUPPORTED`

**Symptom:** A step describes where it goes next in a form the designer cannot read, so its outgoing link was skipped.

**Cause:** A step describes where it goes next in a form the designer cannot read, so its outgoing link was skipped.

**What to change:** Rewrite the reported step’s outgoing routing field into the selected reader’s supported nonblank target/branch shape; the malformed outgoing route is skipped and retrying unchanged input is not useful.

**Related Guidelines topic:** [`connectivity`](bwd://topic/connectivity)

<a id="troubleshooting-route-target-missing"></a>
