<!-- Canonical source: bwd://docs/troubleshooting; section 9 -->
### `DESIGNER_PROFILE_UNKNOWN_FIELD`

**Symptom:** The profile declares a field this version does not recognise; remove it or correct the spelling.

**Cause:** An own string key at the reported path is outside that record's closed v1 field set. The same code is used for unknown theme token keys and unknown theme style-region names; unknown properties inside a valid style region use DESIGNER_PROFILE_STYLE_PROPERTY_UNSUPPORTED instead.

**What to change:** Remove the key or rename it to the exact published field, semantic-token, or style-region key for that record. Do not retain extension fields in closed profile records; put host-owned generic JSON only in an implemented open-data field such as tokens or canvas when that is the intended data.

**Related Guidelines topic:** [`customization`](bwd://topic/customization)

<a id="troubleshooting-designer-profile-accessor-value"></a>
