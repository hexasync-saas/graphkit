<!-- Canonical source: bwd://docs/troubleshooting; section 256 -->
### `DESIGNER_LOCAL_WORKSPACE_REVISION_CONFLICT`

**Symptom:** Someone or something else saved the workspace first; reload it before saving your changes again.

**Cause:** The durable record's actual revision no longer equals the expected revision supplied with the save, so optimistic concurrency refuses to overwrite the newer state.

**What to change:** Reload the durable workspace, reconcile or reapply the local change, and save against the returned actual revision. Repeating the stale expected revision remains refused.

**Related Guidelines topic:** [`storage`](bwd://topic/storage)

<a id="troubleshooting-designer-local-workspace-revision-exhausted"></a>
