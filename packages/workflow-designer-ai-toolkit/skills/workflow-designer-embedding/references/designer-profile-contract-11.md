<!-- Canonical source: bwd://docs/designer-profile-contract; section 11 -->
### Step 2 — Match and classify the node

[specificity](bwd://docs/glossary#specificity "The precedence score used to choose between matching node rules.") is the count of normalized valid exact predicates. A simple matcher must declare at least one member from or alongside the seven supported fields, but retained unsupported or non-scalar members may leave zero normalized valid predicates. Every normalized valid predicate must match a present snapshot field with JavaScript SameValue semantics (`Object.is`): matching is case-sensitive and `+0` differs from `-0`. Unsupported or non-scalar matcher fields are retained in `invalidMatchers` for correction but do not count toward specificity.

The complete node-rule precedence tuple is `priority:desc → specificity:desc → declarationIndex:asc → ruleId:asc`. JSONata is the alternative branch to `matcher` plus `result`; it may inspect the broader immutable `RuleInputSnapshot`, not merely the seven simple fields, and its specificity is zero.

