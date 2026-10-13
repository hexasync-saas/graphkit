<!-- Canonical source: bwd://docs/designer-profile-contract; section 13 -->
### Step 4 — Select the connection by resolved endpoints

A connectivity selector contains only optional `sourceShapeId` and `targetShapeId`, requires at least one, and treats an omitted endpoint as a wildcard. Each supplied id must reference a declared shape. It cannot select on step fields, `semanticRole`, `connectivityKey`, labels, or route kinds. First resolve both endpoint shapes; then apply the complete tuple `priority:desc → endpointSpecificity:desc → declarationIndex:asc → ruleId:asc`.

