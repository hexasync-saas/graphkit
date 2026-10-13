<!-- Canonical source: bwd://docs/troubleshooting; section 20 -->
### `DESIGNER_PROFILE_SHAPE_BOUNDS_CONTRADICTORY`

**Symptom:** A shape sets a minimum size larger than its maximum size, so the sizes contradict each other.

**Cause:** For a resizable shape, minWidth is greater than maxWidth or minHeight is greater than maxHeight. An initial size outside otherwise ordered bounds is a different DESIGNER_PROFILE_INVALID_INPUT condition.

**What to change:** At the reported sizing record, lower the minimum or raise/remove the maximum so minWidth <= maxWidth and minHeight <= maxHeight, then also keep initialWidth and initialHeight inside every retained bound.

**Related Guidelines topic:** [`customization`](bwd://topic/customization)

<a id="troubleshooting-designer-profile-style-property-unsupported"></a>
