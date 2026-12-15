# AGENTS.md

Rules for every agent and contributor working in this repository.

1. **graphkit is a general-purpose library.** No product, customer or business
   vocabulary in `packages/*/src` or `styles/`. The forbidden-word spec in
   `packages/graphkit/src/__tests__/forbidden-words.spec.ts` lists the words.
   A host supplies its own names, tones and renderers.
2. **Behaviour does not change during a rename.** A rename changes names and the
   matching test expectations only; it never changes what the canvas draws.
3. **No evidence or parity machinery.** Do not build evidence, provenance,
   lineage or parity gates. Tests assert behaviour and operation counts, never
   time.
4. **Build and test never read another repository's checkout.** Everything a
   build or test needs lives in this repository or comes from the registry.
5. **Every rename of a public class, CSS variable, attribute, tone or export
   gets a row in `MIGRATION.md`.** graphkit ships no alias for an old name.
6. **No colour literal in `src/`.** Defaults live in `styles/theme.css`, which
   reads `@beehexa/design-tokens`.
7. **Commit and push only when the owner asks**, on a feature branch.
8. **Releases come from a `YYMM.DD.N` tag.** A version is never re-packed.
