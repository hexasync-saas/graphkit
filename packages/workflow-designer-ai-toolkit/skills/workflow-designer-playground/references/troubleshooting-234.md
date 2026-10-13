<!-- Canonical source: bwd://docs/troubleshooting; section 234 -->
### `DESIGNER_PLAYGROUND_RENDERER_MOUNT_FAILED`

**Symptom:** The canvas could not be set up in this page, so the playground has nothing to show.

**Cause:** The selected renderer adapter threw while mounting or returned a mount handle that was not an object with a dispose function; the same diagnostic is also returned if the host container cannot commit the candidate mount. The failed adapter is named in safeDetails.adapter, and the previous committed mount is retained when one exists.

**What to change:** Fix the adapter identified by safeDetails.adapter so its mount completes for the supplied canonical state and scene and returns { dispose: () => void }; also ensure the host container accepts replaceChildren. Then activate that renderer again. Do not change the renderer-neutral workflow merely to suppress an adapter mount failure.

**Related Guidelines topic:** [`playground`](bwd://topic/playground)

<a id="troubleshooting-designer-playground-profile-compile-failed"></a>
