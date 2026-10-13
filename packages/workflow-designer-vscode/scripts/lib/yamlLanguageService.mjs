/**
 * Story 4.7 / AC-3 — installing the YAML LANGUAGE SERVICE into a smoke host, OFFLINE.
 *
 * ⛔ WHY THIS EXISTS AT ALL. `yaml.schemas` is `redhat.vscode-yaml`'s setting, not VS Code's, and the
 * editor REFUSES to write a configuration key no installed extension contributes:
 *   "Unable to write to Workspace Settings because yaml.schemas is not a registered configuration."
 * So for as long as no smoke host carried the YAML extension, `installIntellisensePack` could only
 * ever answer `DESIGNER_INTELLISENSE_WRITE_FAILED` and the `intellisense` release fact was DECLARED
 * `capability-unavailable` on all four host rows. A fact that is declared everywhere measures
 * nothing. The extension is therefore installed into the hosts, and the probe now proves the write.
 *
 * ⛔ AND IT MUST GO INTO BOTH HOSTS OF EVERY LAUNCHER — the CONTROL host and the MEASUREMENT host.
 * AD-38 §2's cap is enforced on `cold - hostBaseline`, which is only a difference between two hosts
 * that differ in exactly ONE thing: our extension. 127500e fixed exactly this defect in the remote
 * launcher (its measurement host loaded 79 co-installed extensions while its control host loaded
 * none, charging ~1.5 s of unrelated startup contention to us). Adding this extension to one side
 * only would reintroduce it, so every call site below installs it symmetrically.
 *
 * ⛔ NO MARKETPLACE. The resource is a directory that already exists on this machine. A VS Code
 * extensions directory is SCANNED, so copying an extension folder into one is a complete install —
 * measured against `code-server --list-extensions`, which reports `redhat.vscode-yaml@1.24.0` from a
 * plain `cp -r` with no `extensions.json` present.
 *
 * ⚠️ ORDERING IS LOAD-BEARING WHERE A VSIX IS ALSO INSTALLED. Once `--install-extension` has written
 * an `extensions.json` CACHE into the directory, later copies are INVISIBLE to the scanner. Measured
 * on serve-web 1.140.0:
 *   copy, then --install-extension  → list-extensions: beehexa-corp…, redhat.vscode-yaml  ✅
 *   --install-extension, then copy  → list-extensions: beehexa-corp…                      ❌
 * So `installYamlLanguageService` is always called BEFORE any `--install-extension`.
 */
import { existsSync, readdirSync } from 'node:fs';
import { cp } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';

/** The id Story 4.5's `WORKFLOW_DESIGNER_YAML_LANGUAGE_SERVICE` requires, at `minVersion` 1.22.0. */
export const YAML_LANGUAGE_SERVICE_ID = 'redhat.vscode-yaml';
export const YAML_LANGUAGE_SERVICE_MIN_VERSION = '1.22.0';

const FOLDER_PATTERN = /^redhat\.vscode-yaml-(\d+)\.(\d+)\.(\d+)$/;

/** Roots a VS Code install on this machine keeps extensions in; first match of each is scanned. */
const SEARCH_ROOTS = [
  join(homedir(), '.vscode-server', 'extensions'),
  join(homedir(), '.vscode', 'extensions'),
  join(homedir(), '.vscode-remote', 'extensions'),
];

/**
 * ⛔ RESOLVED, NEVER ASSUMED — and a MISS THROWS rather than quietly letting the host fall back to
 * the declared code this module exists to eliminate. A silent fallback would make a broken harness
 * indistinguishable from a host limit, which is the exact failure mode Story 4.7 is correcting.
 *
 * @returns the absolute path of the newest `redhat.vscode-yaml-*` folder found on this machine.
 */
export const resolveYamlLanguageServicePath = () => {
  if (process.env.BWD_YAML_EXTENSION_DIR) {
    const override = process.env.BWD_YAML_EXTENSION_DIR;
    if (!existsSync(join(override, 'package.json'))) {
      throw new Error(`BWD_YAML_EXTENSION_DIR=${override} holds no package.json.`);
    }
    return override;
  }
  const found = [];
  for (const root of SEARCH_ROOTS) {
    if (!existsSync(root)) continue;
    for (const name of readdirSync(root)) {
      const match = FOLDER_PATTERN.exec(name);
      if (match === null) continue;
      if (!existsSync(join(root, name, 'package.json'))) continue;
      found.push({ path: join(root, name), version: match.slice(1, 4).map(Number) });
    }
  }
  if (found.length === 0) {
    throw new Error(
      `No ${YAML_LANGUAGE_SERVICE_ID} extension folder was found under ${SEARCH_ROOTS.join(', ')}. `
      + 'The host smokes install it into their own extensions directories to make the Story 4.7 '
      + '`intellisense` fact provable; point BWD_YAML_EXTENSION_DIR at an extracted copy.',
    );
  }
  found.sort((a, b) => b.version[0] - a.version[0]
    || b.version[1] - a.version[1]
    || b.version[2] - a.version[2]);
  return found[0].path;
};

/**
 * Copies the resolved YAML language service into `extensionsDirectory`.
 *
 * ⚠️ COPIED, never symlinked and never pointed at in place: the source is the DEVELOPER'S OWN
 * extensions directory, which a run must read and must never write into.
 *
 * @returns the source path, so a launcher can print what it installed.
 */
export const installYamlLanguageService = async (extensionsDirectory) => {
  const source = resolveYamlLanguageServicePath();
  await cp(source, join(extensionsDirectory, source.split('/').at(-1)), { recursive: true });
  return source;
};
