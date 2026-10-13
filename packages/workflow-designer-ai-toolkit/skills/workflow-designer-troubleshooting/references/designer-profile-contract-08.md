<!-- Canonical source: bwd://docs/designer-profile-contract; section 8 -->
## Shapes and sizing

Under each [shape id](bwd://docs/glossary#shape-id "The profile-local key that selects one declared node shape."), a [shape geometry](bwd://docs/glossary#shape-geometry "The portable geometric primitive used to draw a node outline.") selects the portable outline primitive and a [sizing mode](bwd://docs/glossary#sizing-mode "The shape-dimension policy that is either fixed or resizable with initial and optional bounding dimensions.") determines its dimensions. The `shapes` record maps author-defined, profile-local ids to declarations. The catalog below lists geometry kinds, not predeclared shape ids; there is no implicit fallback to its first entry.

| Geometry kind |
| --- |
| `rectangle` |
| `square` |
| `triangle-up` |
| `triangle-right` |
| `triangle-down` |
| `triangle-left` |
| `diamond` |
| `ellipse` |
| `circle` |
| `hexagon` |

Each declaration is a closed record:

| Declaration member | Required | Meaning |
| --- | --- | --- |
| `geometry` | required | Selects one geometry kind from the catalog above. |
| `sizing` | required | Selects exactly one sizing variant below. |
| `contentKey` | optional | Carries a nonblank valid-Unicode inert registry key, bounded by `DESIGNER_PROFILE_LIMITS.maxStringLength`; executable content remains host-registered. |

Both sizing variants are closed records, so an unknown member is rejected.

| Mode | Member | Required | Meaning |
| --- | --- | --- | --- |
| `fixed` | `mode` | required | Must be `fixed`. |
| `fixed` | `width` | required | Exact width. |
| `fixed` | `height` | required | Exact height. |
| `resizable` | `mode` | required | Must be `resizable`. |
| `resizable` | `initialWidth` | required | Width used when the host supplies no design size. |
| `resizable` | `initialHeight` | required | Height used when the host supplies no design size. |
| `resizable` | `minWidth` | optional | Inclusive lower width bound. |
| `resizable` | `minHeight` | optional | Inclusive lower height bound. |
| `resizable` | `maxWidth` | optional | Inclusive upper width bound. |
| `resizable` | `maxHeight` | optional | Inclusive upper height bound. |

Every dimension must be a finite number in the inclusive range 1 through 1000000. Fractional values are legal; dimensions are not restricted to integers. These endpoints come from `DESIGNER_SHAPE_DIMENSION_MIN` and `DESIGNER_SHAPE_DIMENSION_MAX`, not `DESIGNER_PROFILE_LIMITS`.

Omitting an optional resizable bound adds no narrower constraint beyond the globally valid 1 through 1000000 requested-dimension domain; Core's validated clamp boundary applies only the bounds that are present.

For each resizable axis, a minimum must not exceed its maximum and the initial value must lie inside all declared bounds. `square` and `circle` require equal fixed width and height or equal resizable initial dimensions; each optional minimum or maximum bound must be supplied as a width/height pair with equal values. Unsupported geometry reports `DESIGNER_PROFILE_SHAPE_GEOMETRY_UNSUPPORTED`; contradictory minimum/maximum bounds report `DESIGNER_PROFILE_SHAPE_BOUNDS_CONTRADICTORY`; a missing required member reports `DESIGNER_PROFILE_MISSING_FIELD`; an unknown member reports `DESIGNER_PROFILE_UNKNOWN_FIELD`; invalid sizing modes or dimensions, out-of-bound initials, unequal square/circle axes, and blank or invalid-Unicode `contentKey` values report `DESIGNER_PROFILE_INVALID_INPUT`; an overlong `contentKey` reports `DESIGNER_PROFILE_STRING_LIMIT_EXCEEDED`.

During full scene compilation, an explicit fixed shape always uses its declared width and height: any host `WorkflowDesign.nodes[*].size` is ignored. Its resolved shape has no `resize` contract, so adapters expose no resize behavior for it. This statement is only about an explicit resolved fixed shape; a shape-less node is not equivalent to one. An explicit resizable shape uses the host design size when present, otherwise its initial dimensions, and then clamps each axis inclusively to its declared bounds. For `square` and `circle`, resolution and later resizing preserve equal axes by using the larger requested axis before clamping.

