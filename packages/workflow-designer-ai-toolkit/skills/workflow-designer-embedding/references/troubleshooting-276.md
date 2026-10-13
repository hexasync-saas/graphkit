<!-- Canonical source: bwd://docs/troubleshooting; section 276 -->
### `DESIGNER_PROFILE_FOLDER_STAGE_FAILED`

**Symptom:** The save could not be prepared to one side, so nothing on disk was changed.

**Cause:** The save could not create a complete private stage: candidate preparation failed unexpectedly, the next folder revision or generated stage id was invalid, publication.stage threw, or the operation used a disposed save session. The published folder was not changed.

**What to change:** Retry save only in a live session with a valid stage id and advanceable revision after the staging port is available. If the session is disposed, open a new one; unchanged retry cannot fix an invalid or exhausted stage id/revision.

**Related Guidelines topic:** [`storage`](bwd://topic/storage)

<a id="troubleshooting-designer-profile-folder-commit-failed"></a>
