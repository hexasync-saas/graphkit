<!-- Canonical source: bwd://docs/troubleshooting; section 13 -->
### `DESIGNER_PROFILE_CYCLIC_VALUE`

**Symptom:** Part of the profile refers back to itself in a loop, which cannot be stored or shared.

**Cause:** While recursively capturing the profile, an object or array refers to itself or to an ancestor still on the active traversal path. Reusing an object in separate non-recursive branches is allowed; an active reference cycle is not.

**What to change:** Break every back-reference in the reported branch and express the data as an acyclic JSON tree. If two branches need the same content, duplicate the inert data rather than linking the objects.

**Related Guidelines topic:** [`customization`](bwd://topic/customization)

<a id="troubleshooting-designer-profile-depth-limit-exceeded"></a>
