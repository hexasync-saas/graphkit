<!-- Canonical source: bwd://docs/troubleshooting; section 11 -->
### `DESIGNER_PROFILE_NON_PLAIN_VALUE`

**Symptom:** A profile entry is an exotic object where an ordinary record of fields was expected.

**Cause:** A value expected to be a record or array has an unsupported prototype: records must have Object.prototype or a null prototype, and arrays must have Array.prototype. Class instances and other exotic containers therefore fail ordinary-data admission.

**What to change:** Materialize the value as a plain object/null-prototype record or ordinary array containing only profile data. Do not pass class instances, typed collections, dates, or custom-prototype arrays into the profile.

**Related Guidelines topic:** [`customization`](bwd://topic/customization)

<a id="troubleshooting-designer-profile-non-json-value"></a>
