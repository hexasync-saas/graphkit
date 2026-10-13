<!-- Canonical source: bwd://docs/styles-and-content-overrides; section 4 -->
## What does not exist in the Profile

At the documented package revision, `DesignerProfile` has no profile-driven per-node shape/rule theme-region style stage or per-node theme-region style override stage. A rule's `styleKey` is validated and carried for host use, but Core and the adapters do not consume it as styling. This does not remove the real rule-selected `contentKey` path: it still selects a host registration whose admitted slots compose inside the content-safe interior. The separate legacy `presentationRules` resolver and editing APIs remain real Model APIs, but they are not a Designer Profile stage. Host-owned `WorkflowDesign.nodes[*].style` is also a real instance-style layer and must not be collapsed into legacy presentation rules.

Theme tokens establish defaults and `themes.<themeId>.styles.<region>.<property>` supplies sparse region overlays, including global content-region overlays such as `nodeLeadingIcon` and `nodeTitle`. The node cascade is profile theme, host-owned `WorkflowDesign.nodes[*].style`, then selection/focus interaction styling. The route cascade is profile theme, host-owned `WorkflowDesign.edges[*].style`, connectivity appearance resolved by Core using published selector precedence, then interaction styling last.

