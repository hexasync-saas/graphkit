/**
 * Story 4.7 — AC-3's `intellisense` fact, measured by reading back what landed on disk.
 *
 * ⛔ THE COMMAND ANSWERING IS NOT THE FACT. `installIntellisensePack` returns
 * `status: 'installed'` with a list of schema paths it CLAIMS to have written; a bound port that
 * wrote nothing would return exactly that. So every claimed path is `stat`ed through
 * `vscode.workspace.fs` — the same filesystem the YAML language server would resolve it on — and
 * `yaml.schemas` is read back out of the editor's own configuration. Both have to agree with the
 * result before the fact is `true`.
 *
 * ⛔ ONE COPY FOR ALL THREE HOSTS, for the reason `profileCommandSmoke.cjs` is one copy: the three
 * evidence files are meant to be diffed, which only works while one piece of code produces them.
 *
 * ⛔ `active` IS NOW ASSERTED WHEREVER THE HARNESS INSTALLED THE LANGUAGE SERVICE, and that is the
 * whole point of Story 4.7's AC-3. It used to be merely RECORDED, because no smoke host carried
 * `redhat.vscode-yaml` and therefore no host could get VS Code to accept a `yaml.schemas` write at
 * all — so every row declared `capability-unavailable` and the fact measured nothing. The launchers
 * now install the YAML language service into the control host AND the measurement host
 * (`scripts/lib/yamlLanguageService.mjs` explains why both), so `requireYamlLanguageService` makes
 * this probe demand the real thing: the service is loaded, the write is ACCEPTED, the schemas it
 * names exist on disk, `yaml.schemas` carries them, and a second run changes nothing.
 */
const INTELLISENSE_COMMAND_ID = 'beehexa.workflowDesigner.installIntellisensePack';

/** The extension that CONTRIBUTES `yaml.schemas`; without it the editor refuses the write. */
const YAML_LANGUAGE_SERVICE_ID = 'redhat.vscode-yaml';

/** `WORKFLOW_DESIGNER_INTELLISENSE_SUBPATH` in `@beehexa/workflow-designer-intellisense`. */
const INTELLISENSE_SUBPATH = '.beehexa/workflow-designer/intellisense';

/**
 * ⛔ A CLOSED SET, and it is the set of HOST LIMITS, never of defects.
 *
 * A browser client's workspace is served by a provider that may refuse a write; a host with no
 * folder has nowhere to install. Both are honest `capability-unavailable` answers. Anything else —
 * a cancelled picker on a single-root workspace, an unknown code, a `failed` with no diagnostic — is
 * a regression and throws.
 */
const HOST_LIMIT_CODES = Object.freeze([
  'DESIGNER_INTELLISENSE_NO_WORKSPACE',
  'DESIGNER_INTELLISENSE_WRITE_FAILED',
]);

/**
 * ⛔ AND THE WRITE FAILURE IS NARROWED TO ONE MEASURED CAUSE.
 *
 * `DESIGNER_INTELLISENSE_WRITE_FAILED` covers a read-only filesystem, an untrusted workspace and a
 * virtual host — all of which would be real defects to wave through on a writable desktop host. The
 * cause every smoke host actually hits is none of those: VS Code refuses to write a setting no
 * installed extension CONTRIBUTES, and `yaml.schemas` belongs to `redhat.vscode-yaml`, which no
 * harness host carries. Measured verbatim, 2026-10-02:
 *   "Unable to write to Workspace Settings because yaml.schemas is not a registered configuration."
 * Anything else behind the same code is a failure.
 */
const UNREGISTERED_SETTING_REASON = /is not a registered configuration/;

const codesOf = (answer) => (Array.isArray(answer && answer.diagnostics)
  ? answer.diagnostics.map(entry => (entry && typeof entry.code === 'string' ? entry.code : 'UNKNOWN')).sort()
  : []);

/**
 * @param {{ allowHostLimit?: boolean, requireYamlLanguageService?: boolean }} options
 *   `allowHostLimit` is `true` only for hosts whose filesystem may refuse;
 *   `requireYamlLanguageService` is `true` for every host the launcher installed the service into,
 *   and it is what turns the declared code back into a measurement.
 * @returns a record whose `installed` decides the fact, plus a `limit` code when it is declared.
 */
async function probeIntellisensePack(
  vscode,
  { allowHostLimit = false, requireYamlLanguageService = false, extensionUri } = {},
) {
  /**
   * ⛔ THE LANGUAGE SERVICE IS CHECKED FROM INSIDE THE HOST, FIRST. A launcher copying a folder into
   * an extensions directory is a CLAIM; `vscode.extensions.getExtension` is the measurement, and a
   * harness whose install silently stopped working must fail here rather than fall back through the
   * `capability-unavailable` branch below — which would look exactly like the defect being fixed.
   */
  let yamlLanguageService = null;
  if (requireYamlLanguageService) {
    const service = vscode.extensions.getExtension(YAML_LANGUAGE_SERVICE_ID);
    if (service === undefined || service === null) {
      throw new Error(
        `${YAML_LANGUAGE_SERVICE_ID} is not loaded in this host, so no \`yaml.schemas\` write can be `
        + 'accepted and the intellisense fact cannot be measured. The launcher is supposed to have '
        + 'installed it into this host\'s extensions directory.',
      );
    }
    yamlLanguageService = {
      id: service.id,
      version: service.packageJSON && service.packageJSON.version,
      extensionKind: service.extensionKind,
    };
  }
  /**
   * ⛔ THE SHIPPED SCHEMAS FIRST, AND ON EVERY HOST, so this fact can fail even where the editor will
   * not accept the setting. AC-1 requires the artefact to carry the IntelliSense Pack schemas from
   * one BOM; a VSIX that stopped staging `assets/intellisense` would otherwise produce exactly the
   * same declared host limit as one that staged them perfectly.
   */
  let packagedSchemas = null;
  if (extensionUri !== undefined) {
    const root = vscode.Uri.joinPath(extensionUri, 'assets', 'intellisense');
    const entries = await vscode.workspace.fs.readDirectory(root);
    const jsonFiles = entries.filter(([name]) => name.endsWith('.json')).map(([name]) => name).sort();
    if (jsonFiles.length < 2) {
      throw new Error(
        `The installed extension carries ${jsonFiles.length} IntelliSense schema(s) under `
        + 'assets/intellisense; the packaged pack is incomplete.',
      );
    }
    packagedSchemas = [];
    for (const name of jsonFiles) {
      const stat = await vscode.workspace.fs.stat(vscode.Uri.joinPath(root, name));
      if (!(stat.size > 0)) throw new Error(`The packaged IntelliSense schema ${name} is empty.`);
      packagedSchemas.push({ name, bytes: stat.size });
    }
  }

  const answer = await vscode.commands.executeCommand(INTELLISENSE_COMMAND_ID);
  if (!answer || answer.command !== INTELLISENSE_COMMAND_ID) {
    throw new Error(`installIntellisensePack is not bound to a capability port: ${JSON.stringify(answer)}`);
  }
  const diagnostics = codesOf(answer);

  if (answer.status !== 'installed') {
    const limit = diagnostics.find(code => HOST_LIMIT_CODES.includes(code));
    const narrowed = limit === 'DESIGNER_INTELLISENSE_NO_WORKSPACE'
      || (limit === 'DESIGNER_INTELLISENSE_WRITE_FAILED'
        && UNREGISTERED_SETTING_REASON.test(String(answer.reason ?? '')));
    /**
     * ⛔ AND THE UNREGISTERED-SETTING EXCUSE DIES THE MOMENT THE SERVICE IS INSTALLED. With
     * `redhat.vscode-yaml` loaded, `yaml.schemas` IS a registered configuration, so that refusal is
     * no longer a host limit — it is a regression, and it throws.
     */
    if (!allowHostLimit || !narrowed || requireYamlLanguageService) {
      throw new Error(
        `installIntellisensePack answered ${answer.status} with ${JSON.stringify(diagnostics)} `
        + `(${answer.reason ?? 'no reason'}); the only declarable host limits are `
        + `${HOST_LIMIT_CODES.join(' / ')}, and a write failure must be the editor refusing an `
        + 'unregistered setting rather than a filesystem that said no.',
      );
    }
    return {
      installed: false,
      limit: 'capability-unavailable',
      status: answer.status,
      reason: String(answer.reason ?? ''),
      diagnostics,
      schemas: 0,
      packagedSchemas,
      yamlLanguageService,
      degraded: 'no-yaml-language-service-registers-yaml.schemas',
    };
  }

  const schemas = Array.isArray(answer.schemas) ? answer.schemas : [];
  if (schemas.length === 0) throw new Error('installIntellisensePack installed zero schemas.');
  const folder = (vscode.workspace.workspaceFolders || [])[0];
  if (folder === undefined) throw new Error('installIntellisensePack reported installed with no workspace folder.');

  for (const schema of schemas) {
    if (typeof schema.path !== 'string' || !schema.path.includes(INTELLISENSE_SUBPATH)) {
      throw new Error(`A schema path ${JSON.stringify(schema.path)} is not under ${INTELLISENSE_SUBPATH}.`);
    }
    if (!Array.isArray(schema.globs) || schema.globs.length === 0) {
      throw new Error(`The schema ${schema.path} is associated with no glob, so nothing resolves it.`);
    }
    /**
     * ⛔ THE BYTES, not the claim. `joinPath` is the editor's own URI arithmetic — never string
     * surgery — so this resolves identically on Windows, over Remote-SSH and in a virtual workspace.
     * The claimed path is workspace-relative and folder-name-prefixed in a multi-root workspace,
     * so the prefix is dropped before joining when it names this folder.
     */
    const relative = schema.path.startsWith(`${folder.name}/`)
      ? schema.path.slice(folder.name.length + 1)
      : schema.path;
    const target = vscode.Uri.joinPath(folder.uri, ...relative.split('/'));
    const stat = await vscode.workspace.fs.stat(target);
    if (!(stat.size > 0)) throw new Error(`The installed schema ${schema.path} is empty on disk.`);
  }

  /**
   * ⛔ AND THE EDITOR'S OWN SETTING, read back. A command that wrote the files but failed to register
   * them would produce a workspace where every schema exists and nothing uses one.
   */
  const configured = vscode.workspace.getConfiguration('yaml').get('schemas') || {};
  const registered = Object.keys(configured);
  const unregistered = schemas.filter(schema => !registered.includes(schema.path));
  if (unregistered.length !== 0) {
    throw new Error(
      `yaml.schemas does not carry ${unregistered.map(schema => schema.path).join(', ')}, `
      + `so the installed schemas are not resolved by anything.`,
    );
  }
  /**
   * ⛔ THE VALUE, NOT ONLY THE KEY. A key present with an empty or mismatched glob list resolves
   * nothing, and would have passed the check above while proving the opposite of what it claims.
   */
  for (const schema of schemas) {
    const entry = configured[schema.path];
    const globs = Array.isArray(entry) ? entry : [entry];
    const missing = schema.globs.filter(glob => !globs.includes(glob));
    if (missing.length !== 0) {
      throw new Error(
        `yaml.schemas[${schema.path}] is ${JSON.stringify(entry)}, which does not associate `
        + `${missing.join(', ')}.`,
      );
    }
  }

  /**
   * ⛔ AND THE DEPENDENCY, ASSERTED RATHER THAN RECORDED, on every host whose launcher installed the
   * YAML language service. `active` is the extension's own answer to "can anything in this editor
   * act on what I just wrote"; a run where the setting was accepted but the service was too old to
   * read it would otherwise record `intellisense: true` for a pack nothing resolves.
   */
  if (requireYamlLanguageService) {
    if (answer.active !== true) {
      throw new Error(
        `installIntellisensePack reported active=${JSON.stringify(answer.active)} with `
        + `${YAML_LANGUAGE_SERVICE_ID} ${yamlLanguageService && yamlLanguageService.version} loaded: `
        + `${answer.dependency ? answer.dependency.message : 'no dependency status'}`,
      );
    }
    if (!answer.dependency || answer.dependency.status !== 'ok') {
      throw new Error(
        `The YAML language service status is ${JSON.stringify(answer.dependency)}, not ok.`,
      );
    }
  }

  /**
   * ⛔ IDEMPOTENT, and asserted rather than hoped. AC-3 of Story 4.5 is that an unrelated setting
   * survives; the regression that would hide here is a second run that removes its own entries,
   * which reports `removedSchemaPaths` naming them.
   */
  const again = await vscode.commands.executeCommand(INTELLISENSE_COMMAND_ID);
  if (again.status !== 'installed' || again.schemas.length !== schemas.length) {
    throw new Error(`A second installIntellisensePack run was not idempotent: ${JSON.stringify(again.status)}`);
  }
  if ((again.removedSchemaPaths || []).length !== 0) {
    throw new Error(
      `A second run removed its own entries: ${JSON.stringify(again.removedSchemaPaths)}.`,
    );
  }
  /**
   * ⛔ IDEMPOTENT MEANS THE SETTING IS UNCHANGED, not merely that the command answered the same way.
   * The re-read is against the editor's own configuration after the second write.
   */
  const configuredAgain = vscode.workspace.getConfiguration('yaml').get('schemas') || {};
  if (JSON.stringify(configuredAgain) !== JSON.stringify(configured)) {
    throw new Error(
      `A second installIntellisensePack run changed yaml.schemas from `
      + `${JSON.stringify(configured)} to ${JSON.stringify(configuredAgain)}.`,
    );
  }

  return {
    installed: true,
    limit: null,
    status: answer.status,
    schemas: schemas.length,
    schemaPaths: schemas.map(schema => schema.path),
    languageAssociations: [...(answer.languageAssociations || [])],
    staleLanguageAssociations: [...(answer.staleLanguageAssociations || [])],
    familyCoverage: (answer.familyCoverage || []).map(entry => ({
      family: entry.family,
      coverage: entry.coverage,
    })),
    /**
     * ⛔ ASSERTED above wherever the launcher installed the language service; still RECORDED on a
     * host that could not be given one, so a reader can tell the two apart.
     */
    active: answer.active === true,
    dependency: answer.dependency ? answer.dependency.status ?? null : null,
    yamlLanguageService,
    diagnostics,
    packagedSchemas,
    schemaAssociations: Object.fromEntries(schemas.map(schema => [schema.path, [...schema.globs]])),
    degraded: answer.active === true ? null : 'no-yaml-language-service-in-harness',
  };
}

module.exports = {
  UNREGISTERED_SETTING_REASON,
  YAML_LANGUAGE_SERVICE_ID,
  INTELLISENSE_COMMAND_ID,
  INTELLISENSE_SUBPATH,
  HOST_LIMIT_CODES,
  probeIntellisensePack,
};
