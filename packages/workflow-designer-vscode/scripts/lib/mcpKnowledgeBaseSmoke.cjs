/**
 * Story 4.7 — AC-3's `mcpKnowledgeBase` fact, measured against the server STAGED INSIDE THE VSIX.
 *
 * ⛔ WHY THIS IS NOT READ OFF THE DOCTOR REPORT. Story 4.6 grew Doctor from eight checks to
 * thirteen, five of which (`docs-resources`, `prompt-recipes`, `example-catalog`,
 * `profile-validation`, `trace-baseline`) are exactly this fact. But
 * `runWorkflowDesignerMcpDoctor` only measures a TRUSTED registration
 * (`clientRegistration.ts:1013-1034`), and the harness client is `manual` / version-untested, so all
 * five come back `could-not-measure` in every host smoke this repository can run. A fact derived
 * from `could-not-measure` is a fact that can never fail, which is the recorded-but-unasserted
 * pattern the whole release gate exists to end.
 *
 * ⛔ SO THE PROTOCOL IS SPOKEN DIRECTLY, to `<extensionPath>/dist/mcp/dist/stdio.js` — the file
 * `scripts/build.mjs` stages and `verify-packaged-node.mjs` asserts is inside the artefact. Nothing
 * here re-implements the server's knowledge: every expectation below is a name the server must
 * advertise or a payload it must return, and the ONE cross-cohort claim —
 * `bwd://guidelines` is the same canonical document `openGuidelines` renders — is made by comparing
 * byte LENGTHS measured in two different processes from two different packages of one BOM.
 *
 * ⚠️ `ELECTRON_RUN_AS_NODE=1`. In a desktop extension host `process.execPath` is the Electron
 * binary, which without this variable opens an editor WINDOW rather than running the script —
 * measured on `code` 1.140.0, which produced a full GUI and no protocol output at all. The triage
 * finding that the production launch descriptor did not set it has since been FIXED: the canonical
 * `resolveWorkflowDesignerMcpLaunchDescriptor()` carries `env: { ELECTRON_RUN_AS_NODE: '1' }`, and
 * `isPackageOwnedLaunch` refuses any descriptor that does not. This probe keeps spawning with the
 * variable explicitly because its job is to measure the Knowledge Base from a known-good launch.
 */
const { spawn } = require('node:child_process');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');

/** Every resource the Knowledge Base must advertise — `workflow-designer-mcp/src/index.ts:396-441`. */
const REQUIRED_RESOURCE_URIS = Object.freeze([
  'bwd://catalog/diagnostics',
  'bwd://catalog/documentation',
  'bwd://examples/profiles',
  'bwd://guidelines',
  'bwd://schema/designer-profile',
  'bwd://status/version',
]);

/** The eight prompt recipes Story 4.6 shipped — `promptRecipes.ts`. */
const REQUIRED_PROMPT_NAMES = Object.freeze([
  'bwd_onboarding',
  'bwd_recipe_connectivity',
  'bwd_recipe_content_template',
  'bwd_recipe_diagnostic_fix',
  'bwd_recipe_layout',
  'bwd_recipe_node_template',
  'bwd_recipe_semantic_tokens',
  'bwd_recipe_theme',
]);

/** The tools epics.md's Knowledge Base criterion names, by capability rather than by count. */
const REQUIRED_TOOL_NAMES = Object.freeze([
  'bwd_doctor',
  'bwd_explain',
  'bwd_generate_example',
  'bwd_guidelines',
  'bwd_lookup',
  'bwd_validate_profile',
  'bwd_version_status',
]);

const MINIMUM_EXAMPLES = 10;
const REQUEST_TIMEOUT_MS = 20_000;
const EXIT_TIMEOUT_MS = 10_000;

const resourceText = (response, uri) => {
  const contents = response && response.result && response.result.contents;
  if (!Array.isArray(contents) || contents.length !== 1 || typeof contents[0].text !== 'string') {
    throw new Error(`The Knowledge Base resource ${uri} returned no single text content.`);
  }
  if (contents[0].text.length === 0) {
    throw new Error(`The Knowledge Base resource ${uri} returned an empty document.`);
  }
  return contents[0].text;
};

/**
 * @param {{ extensionPath: string, protocolVersion: string, packageVersion: string,
 *           guidelinesBytes: number }} input
 */
async function probeMcpKnowledgeBase({
  extensionPath, protocolVersion, packageVersion, guidelinesBytes,
}) {
  if (typeof extensionPath !== 'string' || extensionPath.length === 0) {
    throw new Error('probeMcpKnowledgeBase needs the installed extension directory.');
  }
  /**
   * ⛔ THE STAGED SERVER'S OWN DECLARED RUNTIME FLOOR, read out of the manifest that shipped beside
   * it — never a number written here.
   *
   * `@beehexa/workflow-designer-mcp` declares `engines.node >= 20.9`, and the extension declares
   * `engines.vscode ^1.90.0`, whose desktop host runs Node 20.9.0 (Electron 29). The two ranges now
   * AGREE at the floor, so on every host this repository can run the Knowledge Base must be PROVEN
   * and this branch must not be taken. It is kept because the floor is a published contract and a
   * future host below it would otherwise be measured as a Knowledge Base failure rather than as the
   * out-of-range runtime it is.
   *
   * ⚠️ HISTORY, so the earlier reading is not repeated. The floor used to read `>= 22.13`, which
   * made this branch fire on the 1.90 floor host and record `capability-unavailable`. The only
   * post-Node-20 API in the staged tree was `Promise.withResolvers` in SIX places in this
   * repository's OWN source — `@modelcontextprotocol/sdk` 1.30.1 does not use it anywhere, and no
   * bundled dependency declares an engines range above `>= 20`. Those six sites now call
   * `workflow-designer-mcp/src/deferred.ts`, so the staged server runs on plain Node 20.x and the
   * declared floor is true rather than merely lower.
   *
   * ⛔ COMPARED ON MAJOR *AND* MINOR. A major-only comparison would have let a 20.5 host through a
   * `>= 20.9` floor, which is exactly the kind of pass this fact exists to refuse.
   */
  const manifestPath = join(extensionPath, 'dist', 'mcp', 'package.json');
  const stagedManifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
  const declaredFloor = String(stagedManifest.engines?.node ?? '');
  const floorParts = declaredFloor.replace(/[^0-9.]/g, '').split('.').map(Number);
  const [floorMajor, floorMinor = 0] = floorParts;
  if (!Number.isInteger(floorMajor) || !Number.isInteger(floorMinor)) {
    throw new Error(`The staged MCP manifest declares no readable engines.node: ${declaredFloor}`);
  }
  const [hostMajor, hostMinor] = process.versions.node.split('.').map(Number);
  if (hostMajor < floorMajor || (hostMajor === floorMajor && hostMinor < floorMinor)) {
    return {
      bound: false,
      limit: 'capability-unavailable',
      hostNode: process.versions.node,
      declaredFloor,
      degraded: 'host-runtime-below-the-staged-servers-declared-engines-floor',
    };
  }

  const entrypoint = join(extensionPath, 'dist', 'mcp', 'dist', 'stdio.js');
  const child = spawn(process.execPath, [entrypoint], {
    cwd: extensionPath,
    stdio: ['pipe', 'pipe', 'pipe'],
    env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' },
  });
  let spawnFailure;
  child.once('error', error => { spawnFailure = error; });
  let stderr = '';
  child.stderr.setEncoding('utf8');
  child.stderr.on('data', chunk => { stderr += chunk; });

  const pending = new Map();
  let buffer = '';
  let nextId = 0;
  child.stdout.setEncoding('utf8');
  child.stdout.on('data', chunk => {
    buffer += chunk;
    let newline = buffer.indexOf('\n');
    while (newline >= 0) {
      const line = buffer.slice(0, newline);
      buffer = buffer.slice(newline + 1);
      newline = buffer.indexOf('\n');
      let message;
      try {
        message = JSON.parse(line);
      } catch {
        // Not a frame this probe is waiting for. The transport writes one JSON object per line
        // (`stdioTransport.ts:313`), so anything else is noise rather than a dropped answer.
        continue;
      }
      const settle = pending.get(message.id);
      if (settle !== undefined) {
        pending.delete(message.id);
        settle(message);
      }
    }
  });

  const request = (method, params) => {
    if (spawnFailure !== undefined) {
      throw new Error(`The staged MCP server could not be spawned: ${spawnFailure.message}`);
    }
    nextId += 1;
    const id = nextId;
    child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`);
    return new Promise((settle, reject) => {
      const timer = setTimeout(() => {
        pending.delete(id);
        reject(new Error(
          `The staged MCP server did not answer ${method} within ${REQUEST_TIMEOUT_MS} ms. `
          + `stderr: ${stderr.slice(0, 500)}`,
        ));
      }, REQUEST_TIMEOUT_MS);
      pending.set(id, message => { clearTimeout(timer); settle(message); });
    });
  };

  try {
    // --- handshake, at the COHORT's protocol revision ------------------------------------------
    const initialized = await request('initialize', {
      protocolVersion,
      capabilities: {},
      clientInfo: { name: 'beehexa-release-gate', version: '1.0.0' },
    });
    const serverInfo = initialized.result && initialized.result.serverInfo;
    if (!initialized.result || initialized.result.protocolVersion !== protocolVersion) {
      throw new Error(
        `The staged MCP server negotiated ${JSON.stringify(initialized.result && initialized.result.protocolVersion)}, `
        + `not the cohort's ${protocolVersion}.`,
      );
    }
    // ⛔ The SERVER's own version against the BOM. A staged tree from another build would answer
    // every question below perfectly and still be the wrong cohort.
    if (!serverInfo || serverInfo.version !== packageVersion) {
      throw new Error(
        `The staged MCP server reports version ${JSON.stringify(serverInfo && serverInfo.version)}, `
        + `not the cohort's ${packageVersion}.`,
      );
    }
    child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' })}\n`);

    // --- docs / resources -----------------------------------------------------------------------
    const listed = await request('resources/list', {});
    const advertised = ((listed.result && listed.result.resources) || [])
      .map(entry => entry && entry.uri)
      .filter(uri => typeof uri === 'string');
    const missingResources = REQUIRED_RESOURCE_URIS.filter(uri => !advertised.includes(uri));
    if (missingResources.length !== 0) {
      throw new Error(`The Knowledge Base does not advertise ${missingResources.join(', ')}.`);
    }
    const documentation = resourceText(
      await request('resources/read', { uri: 'bwd://catalog/documentation' }),
      'bwd://catalog/documentation',
    );
    const diagnosticsCatalog = resourceText(
      await request('resources/read', { uri: 'bwd://catalog/diagnostics' }),
      'bwd://catalog/diagnostics',
    );
    const guidelines = resourceText(
      await request('resources/read', { uri: 'bwd://guidelines' }),
      'bwd://guidelines',
    );
    resourceText(
      await request('resources/read', { uri: 'bwd://schema/designer-profile' }),
      'bwd://schema/designer-profile',
    );
    resourceText(
      await request('resources/read', { uri: 'bwd://status/version' }),
      'bwd://status/version',
    );
    /**
     * ⛔ ONE COHORT'S DOCUMENTATION, PROVEN RATHER THAN ASSUMED. `openGuidelines` renders the
     * canonical document out of `@beehexa/workflow-designer-docs` inside the extension host;
     * `bwd://guidelines` serves it out of the MCP server staged in the same VSIX. AC-1 says both come
     * from ONE BOM, and two packages that disagreed by a byte would both still "work".
     */
    if (guidelines.length !== guidelinesBytes) {
      throw new Error(
        `The MCP Knowledge Base serves ${guidelines.length} bytes of Guidelines while the extension's `
        + `renderer serves ${guidelinesBytes}; the docs component is not one cohort.`,
      );
    }

    // --- examples -------------------------------------------------------------------------------
    const catalogue = JSON.parse(resourceText(
      await request('resources/read', { uri: 'bwd://examples/profiles' }),
      'bwd://examples/profiles',
    ));
    const examples = Array.isArray(catalogue.examples) ? catalogue.examples : [];
    if (examples.length < MINIMUM_EXAMPLES) {
      throw new Error(`The example catalogue carries ${examples.length} examples, fewer than ${MINIMUM_EXAMPLES}.`);
    }
    // ⛔ AC-1 of Story 4.6 names this payload exactly: a validated example, its schema paths, its
    // diagnostics and its topic links. An example missing any of them is an answer an AI client
    // cannot act on, and counting entries would not have noticed.
    for (const example of examples) {
      const id = JSON.stringify(example && example.id);
      // The validated profile the example teaches, as a document rather than a name.
      if (!example || example.source === null || typeof example.source !== 'object') {
        throw new Error(`Example ${id} carries no source profile.`);
      }
      if (typeof example.canonicalYaml !== 'string' || example.canonicalYaml.length === 0) {
        throw new Error(`Example ${id} carries no canonical YAML, so it cannot be copied into a profile.`);
      }
      // ⛔ Its PROVENANCE and its links. An example with no schema path, no diagnostic and no topic is
      // a snippet an AI client can paste and cannot explain, which is the opposite of a Knowledge Base.
      for (const key of ['sources', 'schemaPaths', 'relatedDiagnosticCodes', 'relatedTopicIds']) {
        const value = example[key];
        if (!Array.isArray(value) || value.length === 0) {
          throw new Error(`Example ${id} carries no usable ${key}.`);
        }
      }
    }

    // --- prompt recipes -------------------------------------------------------------------------
    const promptList = await request('prompts/list', {});
    const promptNames = ((promptList.result && promptList.result.prompts) || [])
      .map(entry => entry && entry.name)
      .filter(name => typeof name === 'string');
    const missingPrompts = REQUIRED_PROMPT_NAMES.filter(name => !promptNames.includes(name));
    if (missingPrompts.length !== 0) {
      throw new Error(`The Knowledge Base does not advertise the prompt recipes ${missingPrompts.join(', ')}.`);
    }
    // ⛔ ADVERTISED IS NOT USABLE. One recipe is fetched for real, because a `prompts/list` that named
    // eight recipes none of which could be rendered is the failure this fact is meant to catch.
    const recipe = await request('prompts/get', { name: 'bwd_recipe_theme', arguments: {} });
    const messages = (recipe.result && recipe.result.messages) || [];
    const content = messages[0] && messages[0].content;
    if (
      recipe.error !== undefined
      || messages.length !== 1
      || messages[0].role !== 'user'
      || !content
      || content.type !== 'text'
      || typeof content.text !== 'string'
      || content.text.length === 0
    ) {
      throw new Error(`The prompt recipe bwd_recipe_theme rendered nothing usable: ${JSON.stringify(recipe)}`);
    }

    // --- tools ----------------------------------------------------------------------------------
    const toolList = await request('tools/list', {});
    const toolNames = ((toolList.result && toolList.result.tools) || [])
      .map(entry => entry && entry.name)
      .filter(name => typeof name === 'string');
    const missingTools = REQUIRED_TOOL_NAMES.filter(name => !toolNames.includes(name));
    if (missingTools.length !== 0) {
      throw new Error(`The Knowledge Base does not advertise the tools ${missingTools.join(', ')}.`);
    }

    // --- clean shutdown -------------------------------------------------------------------------
    child.stdin.end();
    const exitCode = await new Promise((settle, reject) => {
      const timer = setTimeout(
        () => reject(new Error('The staged MCP server did not exit after stdin closed.')),
        EXIT_TIMEOUT_MS,
      );
      child.once('close', code => { clearTimeout(timer); settle(code); });
    });
    if (exitCode !== 0) {
      throw new Error(`The staged MCP server exited ${exitCode}. stderr: ${stderr.slice(0, 500)}`);
    }

    return {
      bound: true,
      entrypointInsideExtension: true,
      protocolVersion,
      serverVersion: serverInfo.version,
      resources: advertised.length,
      documentationBytes: documentation.length,
      diagnosticsCatalogBytes: diagnosticsCatalog.length,
      guidelinesBytes: guidelines.length,
      examples: examples.length,
      prompts: promptNames.length,
      tools: toolNames.length,
      exitCode,
      degraded: null,
    };
  } finally {
    if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL');
  }
}

module.exports = {
  REQUIRED_RESOURCE_URIS,
  REQUIRED_PROMPT_NAMES,
  REQUIRED_TOOL_NAMES,
  MINIMUM_EXAMPLES,
  probeMcpKnowledgeBase,
};
