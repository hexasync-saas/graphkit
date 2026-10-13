/**
 * The release gate's environment partition, as a pure function (Story 4.6).
 *
 * ⛔ EXTRACTED SO IT CAN BE TESTED. `scripts/collect-evidence.mjs` needs a built VSIX, a packaged
 * smoke child and three host launchers before it can reach this decision, so the decision itself
 * would only ever have been exercised by the gate it defines. Here it is a function over two JSON
 * documents, and `src/__tests__/releaseCohort.atdd.spec.ts` drives every row of the I/O matrix
 * through it: row present, declared unexercised, and neither.
 *
 * ⛔ AN ABSENT ROW IS NOT AN ABSENT ROW. Before this story a host that silently stopped being
 * exercised looked exactly like one that never was. Every required environment must have EITHER a
 * host row carrying all nine AC-3 facts OR a committed declaration; neither is a failure in both
 * modes, and a declaration is a failure under `--release`.
 */
export const REQUIRED_RELEASE_ENVIRONMENTS = Object.freeze(['localDesktop', 'remoteDesktop', 'browserClient']);

/**
 * AC-3 names exactly these NINE, so the record is required to carry exactly these nine.
 *
 * ⛔ FOUR WERE ADDED BY STORY 4.7, and each is a MEASUREMENT rather than a restatement of a
 * neighbouring one:
 *   * `intellisense`      — `installIntellisensePack` ran and the schemas it claims are on disk.
 *   * `mcpKnowledgeBase`  — the MCP server STAGED INSIDE THE VSIX answered a real protocol session
 *                           with its documentation resources, prompt recipes and example catalogue.
 *   * `playgroundReload`  — a change made outside the playground reached it through the running
 *                           bridge's change channel.
 *   * `conflictHandling`  — Epic 2's compare-and-swap REFUSED a stale write and completed the
 *                           documented overwrite.
 *
 * The old five asserted that the extension started, forwarded, saw a folder, bound MCP and stopped.
 * Everything Epic 4 built BETWEEN those two ends was recorded nowhere, so a release in which the
 * IntelliSense pack installed nothing, the Knowledge Base shipped an empty catalogue, the playground
 * never saw a folder change and a stale save silently won would have exited 0.
 */
export const REQUIRED_ENVIRONMENT_FACTS = Object.freeze([
  'startup',
  'forwarding',
  'folderAccess',
  'intellisense',
  'mcpKnowledgeBase',
  'playgroundReload',
  'conflictHandling',
  'mcp',
  'shutdown',
]);

/**
 * ⛔ THE ONLY NON-`true` VALUE A FACT MAY CARRY, and it is a closed list.
 *
 * A fact is PROVEN (`true`) or it is a DECLARED capability code — `capability-unavailable` is what a
 * browser client honestly answers for the three process-gated facts, and recording it as a code
 * rather than as `false` is what keeps "the capability gate fired correctly" apart from "something
 * failed". Anything else — `false`, `null`, a free-text string — is a FAILURE. Accepting
 * `!== undefined` asserted the evidence file's SHAPE rather than that anything worked: a row saying
 * `mcp: false, shutdown: false` passed in both modes, which is the recorded-but-unasserted pattern
 * this whole story exists to end, reproduced one level up.
 */
export const DECLARED_FACT_CODES = Object.freeze(['capability-unavailable']);

const factVerdict = (value) => {
  if (value === true) return 'proven';
  if (typeof value === 'string' && DECLARED_FACT_CODES.includes(value)) return 'declared';
  if (value === undefined) return 'missing';
  return 'invalid';
};

export const partitionReleaseEnvironments = ({
  hosts = {},
  declarations = [],
  releaseMode = false,
  now = Date.now(),
} = {}) => {
  if (!Array.isArray(declarations)) {
    throw new Error('evidence/unexercised-environments.json must be an array of declarations.');
  }
  const failures = [];
  const environments = {};
  for (const environment of REQUIRED_RELEASE_ENVIRONMENTS) {
    const rows = Object.entries(hosts)
      .filter(([, row]) => row?.environment === environment)
      .map(([name, row]) => ({ name, row }));
    const complete = [];
    for (const { name, row } of rows) {
      const facts = row.facts !== null && typeof row.facts === 'object' ? row.facts : {};
      const verdicts = REQUIRED_ENVIRONMENT_FACTS.map(fact => [fact, factVerdict(facts[fact])]);
      const unusable = verdicts.filter(([, verdict]) => verdict !== 'proven' && verdict !== 'declared');
      if (unusable.length === 0) {
        complete.push({ name, row, facts });
        continue;
      }
      // ⛔ NAMED, and a failure rather than a quiet exclusion. A row present but not proving its facts
      // is the case an `!== undefined` check let through.
      for (const [fact, verdict] of unusable) {
        failures.push(
          `${environment}: host row ${name} does not prove ${fact} (${verdict}: `
          + `${JSON.stringify(facts[fact])}). A fact must be true or one of `
          + `${DECLARED_FACT_CODES.join(', ')}.`,
        );
      }
    }
    if (complete.length !== 0) {
      /**
       * ⛔ EVERY COMPLETE ROW IS READ, not just the first `readdir` returned. `localDesktop` has two
       * host files — the engines floor and stable — and recording `complete[0].row.facts` made the
       * evidence depend on directory order: a floor host whose `mcp` was false and a stable host whose
       * `mcp` was true would report whichever arrived first. Rows must AGREE, and a disagreement is a
       * failure rather than a silent pick.
       */
      const facts = {};
      for (const fact of REQUIRED_ENVIRONMENT_FACTS) {
        const values = [...new Set(complete.map(entry => entry.facts[fact]))];
        const declaredValues = values.filter(value => value !== true);
        /**
         * ⛔ A MIX OF `true` AND ONE DECLARED CODE RECORDS THE CODE — never `true` (Story 4.7).
         *
         * `localDesktop` is TWO hosts: the engines floor (VS Code 1.90.0) and stable. The floor can
         * be weaker than stable at a fact — at the old 1.74.3 floor there was no
         * `globalThis.crypto.subtle`, so `defaultProfileFolderDigest()` returned undefined, every
         * canonical member failed to hash, and the folder opened READ-ONLY with no save session at
         * all, costing `conflictHandling` and `playgroundReload`; at 1.90.0 WebCrypto is present but
         * the host's Node 20.9 is still below the MCP package's `engines.node >= 22.13`.
         * The only two alternatives to recording the weaker value were
         * teaching it to claim `true` for something it provably cannot do, or deleting the floor host
         * from the matrix. Recording the DECLARED code is strictly the most conservative of the
         * three: the environment never over-claims, and a reader sees the weakest host's answer.
         *
         * ⛔ WHAT STAYS A FAILURE IS WHAT THE RULE WAS WRITTEN FOR. `false`, `null` and free text
         * never reach here — `factVerdict` already rejected them above, naming the row. Two DIFFERENT
         * declared codes are still a disagreement: that is two hosts giving two different reasons,
         * which is a record nobody can read, not a conservative merge.
         */
        if (declaredValues.length > 1) {
          failures.push(
            `${environment}: host rows disagree on ${fact} (${complete
              .map(entry => `${entry.name}=${JSON.stringify(entry.facts[fact])}`).join(', ')}).`,
          );
          facts[fact] = false;
          continue;
        }
        facts[fact] = declaredValues.length === 1 ? declaredValues[0] : true;
      }
      const assets = [...new Set(complete.map(entry => entry.row.playgroundAssets ?? null))];
      // ⛔ The browser application is Epic 7's, and its absence is a DECLARED state: a row that
      // stopped declaring it would be a row that stopped knowing whether the assets shipped.
      if (assets.includes(null)) {
        failures.push(`${environment}: a host row declares no playgroundAssets state.`);
      } else if (assets.length !== 1) {
        failures.push(`${environment}: host rows disagree on playgroundAssets (${assets.join(', ')}).`);
      }
      environments[environment] = {
        state: 'exercised',
        hosts: complete.map(entry => entry.name),
        facts,
        playgroundAssets: assets.length === 1 ? assets[0] : null,
      };
      continue;
    }
    const declared = declarations.find(entry => entry?.environment === environment);
    if (declared === undefined) {
      failures.push(
        `${environment}: required environment not accounted for — no host evidence row carrying all `
        + `${REQUIRED_ENVIRONMENT_FACTS.length} facts (${REQUIRED_ENVIRONMENT_FACTS.join(', ')}) and no declaration in `
        + 'evidence/unexercised-environments.json.',
      );
      environments[environment] = { state: 'unaccounted' };
      continue;
    }
    const missingFields = ['state', 'reason', 'owner', 'expiry']
      .filter(field => typeof declared[field] !== 'string' || declared[field].length === 0);
    if (declared.state !== 'unexercised' || missingFields.length !== 0) {
      failures.push(
        `${environment}: the declaration is incomplete `
        + `(${missingFields.join(', ') || 'state must be "unexercised"'}).`,
      );
    } else if (Number.isNaN(Date.parse(declared.expiry))) {
      failures.push(`${environment}: the declaration expiry ${declared.expiry} is not a date.`);
    } else if (Date.parse(declared.expiry) < now) {
      // A waiver with no end date is a permanent excuse; an expired one is a decision that came due.
      failures.push(`${environment}: the unexercised declaration expired on ${declared.expiry}.`);
    }
    environments[environment] = { ...declared, state: 'unexercised' };
    if (releaseMode) {
      failures.push(
        `${environment}: declared unexercised, which --release mode refuses (${declared.reason}).`,
      );
    }
  }
  /**
   * ⛔ A WAIVER MUST NAME A REQUIRED ENVIRONMENT. A typo — `remoteDeskop` — produced BOTH an
   * unaccounted-environment failure and a silently unread waiver, and a waiver for a retired
   * environment could live in the file forever with nothing ever reading it again.
   */
  for (const declared of declarations) {
    const name = declared?.environment;
    if (!REQUIRED_RELEASE_ENVIRONMENTS.includes(name)) {
      failures.push(
        `evidence/unexercised-environments.json declares ${JSON.stringify(name)}, which is not one of `
        + `${REQUIRED_RELEASE_ENVIRONMENTS.join(', ')}.`,
      );
    }
  }
  return { environments, failures };
};
