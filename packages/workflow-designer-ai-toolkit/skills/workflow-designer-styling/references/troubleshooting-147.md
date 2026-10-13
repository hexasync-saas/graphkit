<!-- Canonical source: bwd://docs/troubleshooting; section 147 -->
### `MISSING_LAYOUT_SCENE_ROOT`

**Symptom:** No top-level workflow was declared, so there is nothing to anchor the drawing on.

**Cause:** No top-level workflow was declared, so there is nothing to anchor the drawing on.

**What to change:** Add a workflow declaration whose workflowPath exactly equals scene.workflowPath.

**Related Guidelines topic:** [`connectivity`](bwd://topic/connectivity)

<a id="troubleshooting-non-plain-layout-value"></a>
