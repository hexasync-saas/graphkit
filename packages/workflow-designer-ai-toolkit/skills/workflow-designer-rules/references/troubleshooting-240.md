<!-- Canonical source: bwd://docs/troubleshooting; section 240 -->
### `DESIGNER_PLAYGROUND_COMPOSITION_LIMIT_EXCEEDED`

**Symptom:** The sample nests workflows inside one another beyond the limit the playground supports.

**Cause:** Ownership validation discovered more than 50,000 workflows while traversing the root and all nested subWorkflows, exceeding the playground's fixed owned-value count boundary.

**What to change:** Reduce the root workflow's nested subWorkflow tree to at most 50,000 workflow records before opening or applying it. Splitting or removing nested branches is required; retrying the same oversized tree is not valid.

**Related Guidelines topic:** [`playground`](bwd://topic/playground)

<a id="troubleshooting-designer-playground-sample-node-identity-duplicate"></a>
