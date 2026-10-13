<!-- Canonical source: bwd://docs/troubleshooting; section 245 -->
### `DESIGNER_PLAYGROUND_HISTORY_INPUT_INVALID`

**Symptom:** What you handed to the history was not plain owned data, so it was not recorded.

**Cause:** History admission could not clone a profile/focus or workflow edit as inert owned data. Rejected forms include functions, symbols, bigint values, cycles, custom-prototype records, accessors, sparse or extended arrays, depth over 64, or more than 50,000 visited values.

**What to change:** Convert the profile, focus, or edit to plain own-data records and dense ordinary arrays containing only supported primitive/data values, with no cycles or accessors and within the depth/count bounds, then submit it again.

**Related Guidelines topic:** [`playground`](bwd://topic/playground)

<a id="troubleshooting-designer-playground-history-disposed"></a>
