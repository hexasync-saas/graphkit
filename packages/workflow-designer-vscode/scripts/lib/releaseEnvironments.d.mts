/**
 * Hand-written types for `releaseEnvironments.mjs`.
 *
 * ⛔ WHY A DECLARATION FILE AND NOT `allowJs`.
 *
 * `src/__tests__/releaseCohort.atdd.spec.ts` is the ONLY consumer of this module that TypeScript
 * sees — `collect-evidence.mjs` is plain ESM and never typechecked — and until this file existed the
 * import was `TS7016: implicitly has an 'any' type`, which took `failures` and every `entry` in a
 * `.some(entry => …)` down with it (eleven further `TS7006`s). Turning on `allowJs` for the package
 * would instead pull all of `scripts/**` into the program, which is a much larger decision than the
 * one this spec needs.
 *
 * ⚠️ HAND-WRITTEN MEANS HAND-MAINTAINED. This states the module's contract; it cannot detect drift
 * from it. Keep the three constant unions in step with the `Object.freeze([…])` literals next door —
 * they are the same lists AC-3 names, and `releaseCohort.atdd.spec.ts` asserts their contents at
 * runtime, so a drift shows up there rather than silently.
 */

export type ReleaseEnvironmentName = 'localDesktop' | 'remoteDesktop' | 'browserClient';

export type ReleaseEnvironmentFact =
  | 'startup'
  | 'forwarding'
  | 'folderAccess'
  | 'intellisense'
  | 'mcpKnowledgeBase'
  | 'playgroundReload'
  | 'conflictHandling'
  | 'mcp'
  | 'shutdown';

/** The only non-`true` value a fact may carry. */
export type DeclaredFactCode = 'capability-unavailable';

export const REQUIRED_RELEASE_ENVIRONMENTS: readonly ReleaseEnvironmentName[];
export const REQUIRED_ENVIRONMENT_FACTS: readonly ReleaseEnvironmentFact[];
export const DECLARED_FACT_CODES: readonly DeclaredFactCode[];

/**
 * ⚠️ `hosts` and `declarations` are `unknown`-valued ON PURPOSE, and that is not laziness.
 *
 * `partitionReleaseEnvironments` is a VALIDATOR: its whole job is to be handed whatever
 * `evidence/hosts/*.json` and `evidence/unexercised-environments.json` happen to contain and say
 * which required environments are accounted for. `releaseCohort.atdd.spec.ts` drives it with rows
 * that are deliberately malformed — a row missing a fact, a row that stopped declaring
 * `playgroundAssets`, a declaration with an empty `owner` — and a declared input shape would have
 * rejected those fixtures at compile time, which is precisely the behaviour under test.
 */
export interface ReleaseEnvironmentPartitionInput {
  readonly hosts?: Readonly<Record<string, unknown>>;
  readonly declarations?: readonly unknown[];
  readonly releaseMode?: boolean;
  readonly now?: number;
}

/**
 * A DISCRIMINATED UNION, because the three verdicts genuinely carry different evidence and the
 * difference is the point: only an `exercised` environment has merged host facts to read. A caller
 * reaching for `.facts` must first say which verdict it expected — see `exercisedFacts` in
 * `releaseCohort.atdd.spec.ts`, which turns that obligation into an extra assertion.
 */
export type ReleaseEnvironmentVerdict =
  | Readonly<{
    state: 'exercised';
    hosts: readonly string[];
    facts: Readonly<Record<ReleaseEnvironmentFact, true | DeclaredFactCode | false>>;
    playgroundAssets: string | null;
  }>
  | Readonly<{
    state: 'unexercised';
    reason?: unknown;
    owner?: unknown;
    expiry?: unknown;
    environment?: unknown;
  }>
  | Readonly<{ state: 'unaccounted' }>;

export interface ReleaseEnvironmentPartition {
  readonly environments: Readonly<Record<ReleaseEnvironmentName, ReleaseEnvironmentVerdict>>;
  readonly failures: readonly string[];
}

export function partitionReleaseEnvironments(
  input?: ReleaseEnvironmentPartitionInput,
): ReleaseEnvironmentPartition;
