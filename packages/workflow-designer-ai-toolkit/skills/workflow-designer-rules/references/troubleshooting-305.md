<!-- Canonical source: bwd://docs/troubleshooting; section 305 -->
### `DESIGNER_PROFILE_COMMAND_NO_TARGET`

**Symptom:** A profile command has neither a URI argument nor an open profile folder to target.

**Cause:** Profile commands do not invent a target or open a file picker.

**What to change:** Supply a profile or bundle file as the command target, or open a profile folder first (`open-profile-folder`).

**Related Guidelines topic:** [`host-integration`](bwd://topic/host-integration)

<a id="troubleshooting-extension-designer-profile-command-state-unavailable"></a>
