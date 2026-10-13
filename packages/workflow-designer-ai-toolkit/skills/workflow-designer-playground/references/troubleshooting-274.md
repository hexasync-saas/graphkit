<!-- Canonical source: bwd://docs/troubleshooting; section 274 -->
### `DESIGNER_PROFILE_FOLDER_READ_FAILED`

**Symptom:** One of the files in the folder could not be read, so the operation stopped.

**Cause:** The adapter could not enumerate, stat, or read a canonical member, or save canonicalization could not take an owned Uint8Array copy of a candidate member.

**What to change:** Restore read access to the reported member and provide valid readable byte content, then reopen or retry the save. Keep the last valid workspace until the complete candidate can be read.

**Related Guidelines topic:** [`storage`](bwd://topic/storage)

<a id="troubleshooting-designer-profile-folder-hash-failed"></a>
