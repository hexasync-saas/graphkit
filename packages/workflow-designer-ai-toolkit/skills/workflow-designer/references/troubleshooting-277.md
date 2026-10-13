<!-- Canonical source: bwd://docs/troubleshooting; section 277 -->
### `DESIGNER_PROFILE_FOLDER_COMMIT_FAILED`

**Symptom:** The prepared save could not be published to the folder, but your work is still held.

**Cause:** A complete staging record exists, but publication.commit threw and the implementation could not prove a successful publish; the candidate remains available through a recovery view.

**What to change:** Use the offered recovery action to revalidate and commit the staged candidate, or discard/reload it if it should not be published. Do not report the candidate as saved or start a blind replacement save.

**Related Guidelines topic:** [`storage`](bwd://topic/storage)

<a id="troubleshooting-designer-profile-folder-recovery-required"></a>
