## What changes for a user of graphkit

<!-- The problem, who is affected, the behaviour before and after, and a concrete example. -->

## How it was checked

- [ ] `yarn typecheck`
- [ ] `yarn test`
- [ ] `yarn lint:package` (manifest or export changes)

## Checklist

- [ ] No business or product vocabulary in `packages/*/src` or `styles/`
- [ ] No colour literal in `src/`; defaults are in `styles/theme.css`
- [ ] A renamed public name has a row in `MIGRATION.md`
- [ ] The package `CHANGELOG.md` is updated
