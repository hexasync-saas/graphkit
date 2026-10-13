<!-- Canonical source: bwd://docs/troubleshooting; section 15 -->
### `DESIGNER_PROFILE_ITEM_LIMIT_EXCEEDED`

**Symptom:** One record in the profile declares more fields than the fixed limit permits.

**Cause:** The candidate exceeds the fixed general decoded-item/key budget: capture counts at most 50,000 profile values, ordinary open-data records are bounded to 50,000 keys, and YAML preflight enforces the corresponding decoded-item bound. This is distinct from the smaller named catalogue limits.

**What to change:** Remove or split data at the reported path until both each ordinary record and the captured profile stay within 50,000 decoded items/keys. Use external host storage for bulk data that is not profile policy; retrying the unchanged oversized value cannot succeed.

**Related Guidelines topic:** [`customization`](bwd://topic/customization)

<a id="troubleshooting-designer-profile-string-limit-exceeded"></a>
