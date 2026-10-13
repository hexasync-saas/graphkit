<!-- Canonical source: bwd://docs/troubleshooting; section 235 -->
### `DESIGNER_PLAYGROUND_PROFILE_COMPILE_FAILED`

**Symptom:** The profile you tried out could not be accepted, so the playground kept the previous one.

**Cause:** The candidate profile passed portable-profile admission and compileDesignerProfile, but the core compile call threw while the profile studio was applying it to the current workflow, design, and registrations. The studio therefore keeps its last valid view.

**What to change:** Correct the candidate profile or the fixed workflow/design/registration input that makes core compilation throw, then call applyProfile again. Retrying the unchanged inputs has no supported benefit because this code is emitted only for a thrown compile, not for an ordinary diagnostic result.

**Related Guidelines topic:** [`playground`](bwd://topic/playground)

<a id="troubleshooting-designer-playground-nested-owner-ambiguous"></a>
