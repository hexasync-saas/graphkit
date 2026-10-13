<!-- Canonical source: bwd://docs/troubleshooting; section 237 -->
### `DESIGNER_PLAYGROUND_PROFILE_FOCUS_NOT_FOUND`

**Symptom:** The part of the sample you asked to focus on does not exist in it.

**Cause:** The requested non-theme focus does not match the canonical scene: a connectivity focus needs a route with the exact routeId and workflowPath, while shape, node-rule, and content focus need a node with the exact nodeId and workflowPath.

**What to change:** Use an existing canonical-scene node or route identity with its full workflowPath, or use { kind: 'theme' } when no node or route focus is required. Reapplying the profile with an absent ID/path pair will keep failing and retain the previous view.

**Related Guidelines topic:** [`playground`](bwd://topic/playground)

<a id="troubleshooting-designer-playground-profile-focus-invalid"></a>
