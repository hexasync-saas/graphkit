# Contributing to graphkit

Thank you for helping. This guide explains how a change gets from your machine
into a release.

## Before you start

- Open an issue first for a new capability, so the scope can be agreed before
  you write code. Bug fixes can go straight to a pull request.
- graphkit is a general-purpose library. Keep product, customer and business
  vocabulary out of the packages; a forbidden-word spec enforces this.
- Read the licence in [LICENSE](LICENSE). By contributing, you agree that
  Beehexa Corp may distribute your contribution under that licence.

## Set up

| Tool | Version |
| --- | --- |
| Node.js | 22.13 or later to use the packages; 22.22.2 or later, or 24.15 or later, to run the tests (jsdom 31). `.node-version` pins the version CI and releases use |
| Yarn | 4.18.0 through Corepack (`corepack enable`) |

```sh
yarn install --immutable
yarn build
yarn typecheck
yarn test
```

## Make a change

1. Write or update a spec next to the code (`src/__tests__/` in each package).
   Tests count operations; they never assert on time.
2. Keep relative imports ending in `.js`.
3. Do not add a colour literal to `src/`; use a `--graphkit-*` CSS variable
   and give it a default in `styles/theme.css`.
4. A rename of a public class, CSS variable, attribute, tone or export needs a
   row in the package's `MIGRATION.md`.
5. Run `yarn lint:package` when you change a manifest or an export.

## Pull requests

- Keep one concern per pull request and describe the user-visible change.
- Fill in the pull request template.
- CI must be green before review.

## Releases

Maintainers publish from a GitHub Release tagged `YYMM.DD.N`. The tag decides
the version of every package; nothing is committed to release.
