<!-- Canonical source: bwd://docs/troubleshooting; section 243 -->
### `DESIGNER_PLAYGROUND_COMPOSITION_INVALID`

**Symptom:** The sample workflow you tried to build is invalid, so the playground kept the previous one.

**Cause:** The composition session could not construct or compile the candidate: admission may reject non-owned data, an edit may violate the active-path/node/connection/geometry contract, ownership traversal may encounter malformed identities, or core compile may throw. The previous draft and scene are retained.

**What to change:** Correct the attempted edit for the current active workflowPath: use existing scoped node/connection IDs, nonblank labels and targets, finite positions, positive finite sizes, and remove outgoing connections before their source node; pass plain owned data and a candidate that core can compile. Then apply the corrected edit again.

**Related Guidelines topic:** [`playground`](bwd://topic/playground)

<a id="troubleshooting-designer-playground-composition-not-open"></a>
