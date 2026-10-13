<!-- Canonical source: bwd://docs/diagnostics-reference; section 13 -->
## Supplemental profile-folder save views

These save results are separate from the versioned model catalogue and its history. Saving a profile folder is all-or-nothing, and when it cannot complete it reports a *view* rather than throwing. A view is a status, the diagnostic that explains it, and the resolutions offered. There are 16 save-session views that carry a diagnostic, out of 21 views in all.

| Status | Diagnostic | You can | What happened | What to do |
| --- | --- | --- | --- | --- |
| `saved` | — | — | The folder on disk matches what the designer last published. Nothing is pending. | Keep editing; the next save starts from this state. |
| `staging` | — | — | A save is in flight: the complete folder has been written aside but not yet published. | Wait. The save resolves itself into one of the other views. |
| `externally-changed` | — | `reload` | Something else changed the folder, and you have no unsaved edit that would be lost. | Reload to pick up the change. |
| `externally-changed` | `DESIGNER_PROFILE_FOLDER_SNAPSHOT_STALE` | `reload` | The folder moved on while the designer was reading it, so its view of the folder is out of date. | Reload. There is no edit of yours at risk in this view. |
| `conflict` | `DESIGNER_PROFILE_FOLDER_SNAPSHOT_STALE` | `reload`, `overwrite` | Your save would overwrite a change someone or something else published first. | Reload to take their version, or overwrite using the confirmation this view carries. |
| `conflict` | `DESIGNER_PROFILE_FOLDER_SNAPSHOT_STALE` | `reload`, `recover`, `discard` | The folder changed underneath a save that had already been written aside and is still recoverable. | Reload to take the published folder, recover to keep the set-aside work, or discard it. |
| `conflict` | `DESIGNER_PROFILE_FOLDER_RECOVERY_STALE` | `reload`, `recover`, `discard` | The set-aside work no longer matches the published folder, so it cannot simply be applied. | Reload to take the published folder, recover to re-examine the set-aside work, or discard it. |
| `conflict` | `DESIGNER_PROFILE_FOLDER_RECOVERY_STALE` | `reload` | A recovery was asked for when nothing recoverable was selected, and the folder has since moved on. | Reload. There is nothing left to recover or discard. |
| `conflict` | `DESIGNER_PROFILE_FOLDER_CONFIRMATION_REQUIRED` | `reload`, `overwrite` | An overwrite was attempted without the confirmation issued for this particular conflict. | Re-read the conflict and overwrite again, passing the confirmation this view carries. |
| `conflict` | `DESIGNER_PROFILE_FOLDER_CONFIRMATION_INVALID` | `reload`, `overwrite` | The overwrite confirmation was wrong, expired, or had already been spent once. | Use the confirmation from the current conflict view, not one kept from earlier. |
| `conflict` | `DESIGNER_PROFILE_FOLDER_CONFIRMATION_INVALID` | `reload` | An overwrite confirmation arrived when there was no conflict left to overwrite. | Reload. Overwrite is not offered, because nothing is in conflict. |
| `recovery` | `DESIGNER_PROFILE_FOLDER_RECOVERY_REQUIRED` | `reload`, `recover`, `discard` | An earlier save was written aside and then abandoned; it needs an explicit decision. | Recover the abandoned work, discard it, or reload the published folder. |
| `recovery` | `DESIGNER_PROFILE_FOLDER_RECOVERY_STALE` | `reload`, `recover`, `discard` | Abandoned work remains, and the copy that was selected no longer matches the folder. | Recover to re-examine the remaining work, discard it, or reload. |
| `recovery` | `DESIGNER_PROFILE_FOLDER_COMMIT_FAILED` | `reload`, `recover`, `discard` | The set-aside folder could not be published, so the work is still held and nothing was lost. | Recover to retry from the held copy, discard it, or reload the published folder. |
| `dirty` | `DESIGNER_PROFILE_FOLDER_STAGE_FAILED` | — | The folder could not be written aside for publication, so nothing was changed on disk. | Save again. This failure can succeed on a retry. |
| `dirty` | `DESIGNER_PROFILE_FOLDER_MEMBER_INVALID` | — | One of the files you asked to save is not something the profile folder may contain. | Correct the offending file. Retrying the save unchanged can never succeed. |
| `dirty` | `DESIGNER_PROFILE_FOLDER_MEMBER_MISSING` | — | A file the profile folder must always contain was absent from what you asked to save. | Add the required file. Retrying the save unchanged can never succeed. |
| `dirty` | `DESIGNER_PROFILE_FOLDER_READ_FAILED` | — | One of the files you asked to save could not be read. | Save again once the file is readable. |
| `dirty` | `DESIGNER_PROFILE_FOLDER_HASH_FAILED` | — | A file could not be fingerprinted, so the designer cannot tell whether it changed. | Re-open the folder; this is a problem with reading it, not with your edit. |
| `dirty` | `DESIGNER_PROFILE_FOLDER_WRITE_PERMISSION_DENIED` | — | The browser did not grant permission to write to the folder you chose. | Grant write permission for the folder and save again. |
| `conflict` | `DESIGNER_PROFILE_FOLDER_WRITE_PERMISSION_DENIED` | `reload`, `recover`, `discard` | Write permission was refused while a conflict or recovery was still open, so that decision is kept. | Grant write permission; the conflict or recovery you were resolving is still waiting. |

The last two rows come from the browser write-permission wrapper rather than from the save session itself; every other row is a view the save session can return directly.

