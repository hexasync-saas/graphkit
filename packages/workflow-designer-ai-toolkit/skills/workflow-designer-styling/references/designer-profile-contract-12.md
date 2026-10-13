<!-- Canonical source: bwd://docs/designer-profile-contract; section 12 -->
### Step 3 — Resolve the shape result

The winning classification requires `shapeId` and may include `semanticRole`, `contentKey`, `styleKey`, and `connectivityKey`. `shapeId` must name a declared shape. No match resolves to the `default` shape. A retained invalid matcher makes its rule applicable and resolves to `unknown` only after every normalized valid predicate on that rule matches; when any valid predicate does not match, the rule is ignored and ordinary winner or no-match fallback resolution continues. A failed applicable JSONata evaluation also resolves to `unknown`. A profile with node rules must declare `default` and a fixed rectangle `unknown` shape.

All five result strings pass through `boundedCatalogString`: each must be a non-empty valid-Unicode string at most 16384 characters long. Whitespace-only values are accepted except where `contentKey` adds its own nonblank check.

| Result string | Field-specific validation | Built-in status at the documented commit |
| --- | --- | --- |
| `shapeId` | The common non-empty valid-Unicode bound plus a referential check against `shapes`; whitespace-only is accepted when that exact catalog key exists. | Consumed for geometry, sizing, and connectivity endpoint selection. |
| `contentKey` | The common bound plus a nonblank check; no catalog check. | Consumed for content resolution. |
| `semanticRole` | The common bound; no catalog check, and whitespace-only is accepted. | Validated and carried for host use; not consumed by built-in stages. |
| `styleKey` | The common bound; no catalog check, and whitespace-only is accepted. | Validated and carried for host use; selects no theme style. |
| `connectivityKey` | The common bound; no catalog check, and whitespace-only is accepted. | Validated and carried for host use; connectivity rules do not select on it. |

Content resolution preserves the exact precedence `inline → custom → shape → global`: inline node content, the classification's `contentKey`, the shape declaration's `contentKey`, then profile `fallbackContentKey`.

