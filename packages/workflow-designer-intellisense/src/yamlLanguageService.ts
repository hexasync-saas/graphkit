/**
 * Dependency declaration and version checking, shared by both HexaSync extensions.
 *
 * ⛔ MOVED, NOT COPIED — from the repository-root extension's `src/lib/requiredExtensions.ts`
 * (AD-17, story AC 6), docstrings intact. `src/lib/requiredExtensions.ts` now re-exports from here,
 * so `test/requiredExtensions.spec.ts` and every sibling caller keep their one implementation.
 *
 * Pure: no `vscode` import, no filesystem, no `node:path`. The web extension
 * host provides none of `fs`, `child_process`, `path`, `process`, `os`, `util`
 * or `url`, so nothing here may reach for them.
 */

/** The whole enum, as DATA — `usableRequirements` validates a declaration against exactly this list. */
export const CLASSIFICATIONS = Object.freeze(['mandatory', 'optional', 'bundled'] as const);

export type Classification = typeof CLASSIFICATIONS[number];

export interface RequiredExtension {
  readonly id: string;
  readonly minVersion: string;
  readonly classification: Classification;
  /** WHY it is needed, and what goes wrong without it. Shown verbatim. */
  readonly reason: string;
  /**
   * The CAPABILITY that degrades without it — required by Story 3.3 AC 4.
   *
   * *"Given an optional dependency is missing, the extension works with that capability degraded, and says
   * WHICH capability."* A reason explains the mechanism; a capability names the thing the developer loses. For
   * an optional dependency the second is the one that matters, because the answer to "so what?" decides whether
   * they go and install it.
   *
   * Optional on the type because a mandatory dependency degrades nothing — without it the feature is absent,
   * not diminished.
   */
  readonly capability?: string;
}

export type CheckStatus = 'ok' | 'missing' | 'too-old';

export interface CheckResult {
  readonly id: string;
  readonly status: CheckStatus;
  readonly installedVersion?: string;
  readonly minVersion: string;
  readonly classification: Classification;
  /** Carried through from the declaration, so a notice can name what degrades. */
  readonly capability?: string;
  readonly message: string;
}

/** Numeric segment compare. Pre-release suffixes are ignored — `1.22.0-rc.1` equals `1.22.0`. */
export function compareVersions(a: string, b: string): number {
  const parse = (v: string): number[] =>
    v
      .split('-')[0]!
      .split('.')
      .map((seg) => Number.parseInt(seg, 10))
      .map((n) => (Number.isNaN(n) ? 0 : n));

  const left = parse(a);
  const right = parse(b);
  const width = Math.max(left.length, right.length);

  for (let i = 0; i < width; i += 1) {
    const l = left[i] ?? 0;
    const r = right[i] ?? 0;
    if (l !== r) return l < r ? -1 : 1;
  }
  return 0;
}

export function checkRequirement(
  req: RequiredExtension,
  installedVersion: string | undefined,
): CheckResult {
  const base = {
    id: req.id,
    minVersion: req.minVersion,
    classification: req.classification,
    ...(req.capability ? { capability: req.capability } : {}),
  };

  if (installedVersion === undefined) {
    return {
      ...base,
      status: 'missing',
      message: `${req.id} is not installed. HexaSync requires ${req.minVersion} or newer. ${req.reason}`,
    };
  }

  if (compareVersions(installedVersion, req.minVersion) < 0) {
    return {
      ...base,
      status: 'too-old',
      installedVersion,
      message: `${req.id} ${installedVersion} is older than the required ${req.minVersion}. ${req.reason}`,
    };
  }

  return {
    ...base,
    status: 'ok',
    installedVersion,
    message: `${req.id} ${installedVersion} satisfies the ${req.minVersion} minimum.`,
  };
}

/** `lookup` returns the installed version of an extension id, or undefined when absent. */
export function checkAll(
  requirements: readonly RequiredExtension[],
  lookup: (id: string) => string | undefined,
): CheckResult[] {
  return requirements.map((req) => checkRequirement(req, lookup(req.id)));
}

/** One thing to tell the developer about a dependency, and how loudly. */
export interface DependencyNotice {
  readonly id: string;
  /** `warning` for a mandatory gap, `information` for a degraded optional capability. */
  readonly severity: 'warning' | 'information';
  readonly message: string;
  /**
   * True when the developer can act on it in the editor — an extension page to open.
   *
   * Story 3.3 AC 1 asks that the developer be GUIDED to install it, not merely told. A message with no route
   * leaves them to search the Marketplace for an id they have just been shown, which is the difference between
   * a diagnosis and a fix.
   */
  readonly offerInstall: boolean;
}

/**
 * What to SAY about a set of check results (Story 3.3).
 *
 * Pure, so the wording and the loudness are testable without an editor — and so the four ACs are asserted
 * against one function rather than against a screenshot.
 *
 * `ok` results produce nothing. A `bundled` dependency likewise: it ships inside this extension, so its absence
 * is a packaging defect, not something a developer can act on, and telling them to install it would send them
 * looking for something that is not on any Marketplace.
 */
export function dependencyNotices(
  results: readonly CheckResult[],
): DependencyNotice[] {
  const notices: DependencyNotice[] = [];
  for (const result of results) {
    if (result.status === 'ok') continue;
    if (result.classification === 'bundled') continue;

    /**
     * An UNKNOWN classification is a declaration defect, not an optional dependency.
     *
     * The `else` branch below treated anything that is not `mandatory` or `bundled` as optional, so a typo —
     * `optionnal`, or a value a future platform adds — would be reported to the developer as a degraded
     * capability. It is SILENTLY SKIPPED here, deliberately: this function is pure (no logger, no editor) and
     * its return value is developer-facing, so surfacing an authoring defect to the end user would be the
     * wrong audience.
     *
     * ⛔ The reporting happens one step EARLIER, in `usableRequirements`, which is the only entry point a
     * declaration reaches the checker through: it now rejects an unrecognised `classification` by name and
     * the caller logs the `rejected` list. The docstring here used to promise "it goes to the log" of a
     * branch that logged nothing and returned nothing — the promise is now kept where the data still exists.
     * This branch stays as defence in depth for a `CheckResult` assembled by hand.
     */
    if (
      result.classification !== 'mandatory' &&
      result.classification !== 'optional'
    ) {
      continue;
    }

    if (result.classification === 'mandatory') {
      // A WARNING, not an error: the extension still loads. But it must be visible, because the failure it
      // describes is otherwise silent (AD-17) — an empty hover looks like a bug in the schemas.
      notices.push({
        id: result.id,
        severity: 'warning',
        message: result.message,
        offerInstall: true,
      });
      continue;
    }

    // OPTIONAL: name the capability, not the mechanism. `capability` is what the developer loses; the reason
    // is already in `message` for whoever wants it.
    notices.push({
      id: result.id,
      severity: 'information',
      message: result.capability
        ? // The minimum is stated for MISSING as well as too-old: a developer about to install it needs the
          // version either way, and "install it" without a floor is an instruction with a hole in it.
          `${result.capability} is unavailable without ${result.id} ${result.minVersion} or newer. ` +
          'Everything else works as usual.'
        : // No capability declared: say what is knowable rather than inventing a consequence.
          `${result.message} This is optional — everything else works as usual.`,
      offerInstall: true,
    });
  }
  return notices;
}

/**
 * Keep only declarations that are actually shaped like one.
 *
 * `checkAll` reads `req.id`, `req.minVersion` and `req.reason`, and the declarations come from `package.json` —
 * so a hand-edited manifest with a missing `minVersion` reached `compareVersions(undefined)` and threw a
 * TypeError during ACTIVATION, outside any try. The extension would fail to load because of a typo in a
 * dependency list. Dropped with a reason instead; the caller logs what it discarded.
 */
export function usableRequirements(
  declared: readonly unknown[],
): { readonly usable: RequiredExtension[]; readonly rejected: string[] } {
  const usable: RequiredExtension[] = [];
  const rejected: string[] = [];
  for (const entry of declared) {
    if (typeof entry !== 'object' || entry === null) {
      rejected.push(String(entry));
      continue;
    }
    const record = entry as Record<string, unknown>;
    const wrong = (['id', 'minVersion', 'reason', 'classification'] as const).filter(
      (key) => typeof record[key] !== 'string' || record[key] === '',
    );
    const described = typeof record['id'] === 'string' ? record['id'] : '(no id)';
    if (wrong.length > 0) {
      rejected.push(`${described} — missing ${wrong.join(', ')}`);
      continue;
    }
    /**
     * ⛔ `classification` is an ENUM, and a nonblank string is not proof of membership.
     *
     * The shape check above only asks for a nonempty string, so `"optionnal"` — or any value a future
     * platform adds — passed as usable, reached `dependencyNotices`, matched neither `mandatory` nor
     * `bundled`, and was dropped there in silence. The declaration defect was then invisible on both
     * sides. Checking the value here is what puts it in `rejected`, which the caller logs.
     */
    if (!CLASSIFICATIONS.includes(record['classification'] as Classification)) {
      rejected.push(
        `${described} — unknown classification ${JSON.stringify(record['classification'])}; expected one of ${CLASSIFICATIONS.join(', ')}`,
      );
      continue;
    }
    usable.push(entry as RequiredExtension);
  }
  return { usable, rejected };
}

/**
 * The YAML language service the Workflow Designer IntelliSense Pack depends on, as a FROZEN
 * declaration.
 *
 * ⛔ `yaml.schemas` IS NOT A VS CODE FEATURE. It is `redhat.vscode-yaml`'s setting, read by
 * `yaml-language-server`. Writing the setting into a workspace that has no YAML language service
 * installed is not an error — the entries sit there, correct, and start working the moment the
 * extension arrives — but it buys the developer NOTHING today, and reporting the install as
 * "IntelliSense is active" would be a claim about completion, hover and diagnostics that no
 * component in the editor is able to honour. So the install still happens, and `active` is false.
 *
 * `mandatory` rather than `optional`: without it the feature is ABSENT, not diminished, which is
 * exactly the distinction `dependencyNotices` draws when it decides between a warning and an
 * information message.
 *
 * The floor is 1.22.0 — the first `redhat.vscode-yaml` whose bundled `yaml-language-server`
 * resolves Draft 2020-12 `$defs`/`$ref` and `prefixItems`. The emitted schemas are Draft 2020-12
 * (`DESIGNER_PROFILE_JSON_SCHEMA.$schema`) and lean on `$defs` throughout, so an older service
 * reports "unable to resolve reference" on a VALID profile — a false diagnostic, which is the one
 * failure mode this whole module exists to avoid.
 */
export const WORKFLOW_DESIGNER_YAML_LANGUAGE_SERVICE: RequiredExtension = Object.freeze({
  id: 'redhat.vscode-yaml',
  minVersion: '1.22.0',
  classification: 'mandatory',
  reason:
    'The Workflow Designer schemas are read by yaml-language-server, which ships inside '
    + 'redhat.vscode-yaml. Without it the associations are written correctly and nothing in the '
    + 'editor acts on them: no completion, no hover, no validation.',
});

/** What the pack can say about the YAML language service after looking for it. */
export type YamlLanguageServiceStatus = Readonly<{
  id: string;
  status: CheckStatus;
  installedVersion?: string;
  minVersion: string;
  /** True when the developer can be sent to the extension page to fix it. */
  offerInstall: boolean;
  message: string;
}>;

/**
 * Decide whether schema-backed language features can actually work.
 *
 * ⛔ THE ONLY PLACE `active` IS DECIDED. A caller that tested `installedVersion !== undefined`
 * itself would re-derive the comparison `compareVersions` owns, and would get the too-old case
 * wrong in precisely the way a developer cannot see: the extension is present, the settings are
 * written, and the references silently fail to resolve.
 *
 * @param installedVersion  the installed extension's `packageJSON.version`, or `undefined` when the
 *   extension is not installed at all. Supplied by the adapter, because reading it needs an editor.
 */
export function checkYamlLanguageService(
  installedVersion: string | undefined,
): YamlLanguageServiceStatus {
  const result = checkRequirement(WORKFLOW_DESIGNER_YAML_LANGUAGE_SERVICE, installedVersion);
  return Object.freeze({
    id: result.id,
    status: result.status,
    ...(result.installedVersion === undefined ? {} : { installedVersion: result.installedVersion }),
    minVersion: result.minVersion,
    // `ok` needs no install route; both failure modes do, and `too-old` needs one as much as
    // `missing` — an update is reached through the same extension page.
    offerInstall: result.status !== 'ok',
    message: result.message,
  });
}

/** True only when the language service that reads `yaml.schemas` is present AND new enough. */
export const yamlLanguageServiceIsUsable = (
  status: YamlLanguageServiceStatus,
): boolean => status.status === 'ok';
