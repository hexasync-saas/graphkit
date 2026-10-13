<!-- Canonical source: bwd://docs/troubleshooting; section 10 -->
### `DESIGNER_PROFILE_ACCESSOR_VALUE`

**Symptom:** A profile value computes itself on read; profiles must hold plain stored values only.

**Cause:** The reported profile property or array entry is an accessor descriptor (a getter/setter) instead of stored data, or a previously enumerated snapshot property disappeared before its descriptor was captured. Validation deliberately does not invoke accessors.

**What to change:** Evaluate the value outside the profile and rebuild the candidate with stable own enumerable data properties and dense data-array entries. Retrying the same accessor/proxy-backed object is not a correction because the boundary will refuse it again.

**Related Guidelines topic:** [`customization`](bwd://topic/customization)

<a id="troubleshooting-designer-profile-non-plain-value"></a>
