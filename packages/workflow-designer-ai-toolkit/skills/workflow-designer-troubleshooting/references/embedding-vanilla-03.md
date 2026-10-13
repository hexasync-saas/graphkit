<!-- Canonical source: bwd://docs/embedding-vanilla; section 3 -->
## Public host integration contract

The consumer owns its host, routes and adapters. No product, repository, route or directory belonging to the supplier is an integration requirement. The public entry is `@beehexa/workflow-designer-model`: `createHostRegistrationRegistry<TContext, TTrustedSource>()`, `HostRegistration`, `HostRegistrationRegistry`, and the lease/result types. Creating a registry installs no globals and activates no surface. Registries are isolated; registrations in one do not authorize another. Compiler `DesignerRegistration` metadata and executable content registries are separate contracts, not activation leases.

