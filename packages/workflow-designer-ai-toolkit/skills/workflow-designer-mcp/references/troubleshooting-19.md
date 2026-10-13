<!-- Canonical source: bwd://docs/troubleshooting; section 19 -->
### `DESIGNER_PROFILE_SHAPE_GEOMETRY_UNSUPPORTED`

**Symptom:** A shape asks for an outline this version does not draw; choose one of the supported shapes.

**Cause:** A shape's geometry value is not one of the ten v1 geometry kinds accepted by geometryKind.

**What to change:** Set the reported geometry to exactly one of rectangle, square, triangle-up, triangle-right, triangle-down, triangle-left, diamond, ellipse, circle, or hexagon.

**Related Guidelines topic:** [`customization`](bwd://topic/customization)

<a id="troubleshooting-designer-profile-shape-bounds-contradictory"></a>
