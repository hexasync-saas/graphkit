<!-- Canonical source: bwd://docs/troubleshooting; section 275 -->
### `DESIGNER_PROFILE_FOLDER_HASH_FAILED`

**Symptom:** A file could not be fingerprinted, so the designer cannot tell whether it changed.

**Cause:** SHA-256 fingerprinting was unavailable, threw, or returned something other than a 32-byte ArrayBuffer for a canonical member, so the adapter could not build a trustworthy snapshot.

**What to change:** Reopen the folder when the configured SHA-256 digest is available and functioning. Editing the member content alone does not correct a missing or broken digest implementation.

**Related Guidelines topic:** [`storage`](bwd://topic/storage)

<a id="troubleshooting-designer-profile-folder-stage-failed"></a>
