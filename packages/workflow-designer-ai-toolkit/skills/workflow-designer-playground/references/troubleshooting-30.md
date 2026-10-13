<!-- Canonical source: bwd://docs/troubleshooting; section 30 -->
### `DESIGNER_DOCUMENTATION_LOOKUP_NOT_FOUND`

**Symptom:** No published documentation entry matches what you looked up; check the spelling of the entry.

**Cause:** A valid documentation request found no published entry. This occurs when bwd_explain receives a real topic id but a fieldPath that is not an exact field path on that TopicDocument, or when bwd_lookup finds no entry of the requested kind whose key, topic id, field path, or meaning contains the case-insensitive query.

**What to change:** For bwd_explain, omit fieldPath to retrieve the whole topic and copy an exact published field path before retrying. For bwd_lookup, inspect bwd://catalog/documentation and retry with the correct kind (shape, token, profile-field, capability, or diagnostic) and a published key or relevant substring; correcting only the query cannot find an entry filed under a different kind.

**Related Guidelines topic:** [`onboarding`](bwd://topic/onboarding)

<a id="troubleshooting-designer-profile-example-not-found"></a>
