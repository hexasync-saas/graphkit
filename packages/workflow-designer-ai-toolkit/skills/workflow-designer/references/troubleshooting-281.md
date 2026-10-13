<!-- Canonical source: bwd://docs/troubleshooting; section 281 -->
### `DESIGNER_PROFILE_FOLDER_CONFIRMATION_INVALID`

**Symptom:** The overwrite confirmation was wrong, expired, or already used once, so nothing was overwritten.

**Cause:** The overwrite confirmation did not equal the current conflict token, no current conflict remained, or the one-shot token had already been consumed by an earlier resolution attempt.

**What to change:** Return to the current conflict, obtain its newly offered confirmation, and use that exact token once. Do not reuse a mismatched, expired, or spent token.

**Related Guidelines topic:** [`storage`](bwd://topic/storage)

<a id="troubleshooting-designer-profile-folder-write-permission-denied"></a>
