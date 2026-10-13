<!-- Canonical source: bwd://docs/troubleshooting; section 14 -->
### `DESIGNER_PROFILE_DEPTH_LIMIT_EXCEEDED`

**Symptom:** The profile nests its values more deeply than the fixed limit allows; flatten the structure.

**Cause:** Profile capture or YAML preflight found nesting deeper than DESIGNER_PROFILE_LIMITS.maxDepth, currently 32. The limit is checked before fully traversing the over-deep branch.

**What to change:** Flatten or split the generic JSON at the reported path so no profile branch exceeds 32 nested levels. Retrying unchanged input cannot pass this fixed limit.

**Related Guidelines topic:** [`customization`](bwd://topic/customization)

<a id="troubleshooting-designer-profile-item-limit-exceeded"></a>
