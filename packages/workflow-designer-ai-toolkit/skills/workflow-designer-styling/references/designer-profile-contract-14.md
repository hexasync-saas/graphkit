<!-- Canonical source: bwd://docs/designer-profile-contract; section 14 -->
### Step 5 — Resolve the complete connection appearance

The winning connectivity rule supplies every appearance member: `color`; `edge.path` and `edge.stroke`; `marker.form` and `marker.placement`; and `sourceHandle.form` and `targetHandle.form`. These are the complete ordered closed vocabularies; the counts and values below are derived directly from the five public constants rather than maintained as a second list.

| Appearance field | Public constant | Count | Ordered values |
| --- | --- | ---: | --- |
| `edge.path` | `DESIGNER_CONNECTIVITY_EDGE_PATHS` | 5 | `straight`, `orthogonal`, `rounded-orthogonal`, `smooth-step`, `bezier` |
| `edge.stroke` | `DESIGNER_CONNECTIVITY_STROKES` | 4 | `solid`, `dashed`, `dotted`, `dash-dot` |
| `marker.form` | `DESIGNER_CONNECTIVITY_MARKER_FORMS` | 6 | `none`, `closed-triangle`, `open-chevron`, `diamond`, `circle`, `bar` |
| `marker.placement` | `DESIGNER_CONNECTIVITY_MARKER_PLACEMENTS` | 3 | `start`, `end`, `both` |
| `sourceHandle.form / targetHandle.form` | `DESIGNER_CONNECTIVITY_HANDLE_FORMS` | 5 | `circle`, `square`, `diamond`, `pill`, `triangle` |

For a matched rule, Core carries the rule's resolved `color` unchanged in one atomic route appearance. The built-in React, Vue, and Vanilla adapters apply that color to the edge, to marker fill and stroke where the selected marker geometry has those paint channels, and to both the source and target handles. The marker form still determines which channels literally exist: `none` draws no marker geometry, and open geometry does not have every fill/stroke channel. A matched rule overrides the `connectionMarker` theme region's `color` and `strokeColor`, while that theme region can still control marker `strokeWidth` and `opacity`.

When no rule matches, only the resolved connection `color` comes from the active theme's `connection.stroke` token. Core supplies the other defaults directly: `edge` is `orthogonal`/`solid`, `marker` is `closed-triangle`/`end`, and both handle forms are `circle`. In this no-match path, the active theme's `connectionMarker` style can override marker fill and stroke, so not every marker channel necessarily uses the resolved connection color; marker `strokeWidth` and `opacity` also remain theme-controlled.

