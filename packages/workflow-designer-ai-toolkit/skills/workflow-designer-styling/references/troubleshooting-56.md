<!-- Canonical source: bwd://docs/troubleshooting; section 56 -->
### `DESIGNER_PROFILE_YAML_TAG_FORBIDDEN`

**Symptom:** The profile text carries a custom type marker, which imports do not allow; remove the marker.

**Cause:** A YAML node has an explicit tag outside the admitted YAML core tags for null, boolean, integer, float, string, map, and sequence.

**What to change:** Remove the custom tag at the reported path and represent the value with an ordinary YAML core scalar, mapping, or sequence; custom constructors and application-specific tagged values are not accepted.

**Related Guidelines topic:** [`import-export`](bwd://topic/import-export)

<a id="troubleshooting-designer-profile-yaml-size-limit-exceeded"></a>
