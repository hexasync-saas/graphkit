import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

/**
 * The extension's profile- and MCP-command diagnostic codes with their fixed explanations.
 *
 * ⛔ READ OUT OF SOURCE, because the extension sits at the TOP of the one-way package graph and
 * depends on the documentation package — so the documentation package can never import it. The
 * release-cohort generator reads version constants out of source with a regular expression that
 * throws when the shape it expects is gone; this does the same, and additionally refuses when a
 * declared code list and its explanation record stop agreeing.
 *
 * ⛔ THE EXPLANATION RECORD IS LOCATED FIRST, then scanned. Each file also holds a `RESOLUTIONS`
 * record keyed by the SAME codes, and an unscoped scan would publish resolution slugs in place of
 * the sentences a reader needs.
 */
export const COMMAND_CONTRACTS = Object.freeze([
  Object.freeze({
    relativePath: 'packages/workflow-designer-vscode/src/profileCommandContracts.ts',
    codesName: 'WORKFLOW_DESIGNER_PROFILE_COMMAND_DIAGNOSTIC_CODES',
    explanationsName: 'WORKFLOW_DESIGNER_PROFILE_COMMAND_EXPLANATIONS',
    codePattern: 'DESIGNER_PROFILE_COMMAND_[A-Z_]+',
  }),
  Object.freeze({
    relativePath: 'packages/workflow-designer-vscode/src/mcpCommandContracts.ts',
    codesName: 'WORKFLOW_DESIGNER_MCP_COMMAND_DIAGNOSTIC_CODES',
    explanationsName: 'WORKFLOW_DESIGNER_MCP_COMMAND_EXPLANATIONS',
    codePattern: 'DESIGNER_MCP_COMMAND_[A-Z_]+',
  }),
]);

const unescape = (value) => value
  .replace(/\\u([0-9a-fA-F]{4})/g, (_, hex) => String.fromCharCode(Number.parseInt(hex, 16)))
  .replace(/\\'/g, "'")
  .replace(/\\\\/g, '\\');

const readCommandContract = async (repositoryRoot, contract) => {
  const sourceUrl = new URL(contract.relativePath, repositoryRoot);
  const source = await readFile(sourceUrl, 'utf8');
  const where = fileURLToPath(sourceUrl);
  const declared = source.match(new RegExp(
    `${contract.codesName} = Object\\.freeze\\(\\[([\\s\\S]*?)\\] as const\\);`,
  ));
  if (declared === null) {
    throw new Error(`${where} no longer declares ${contract.codesName}.`);
  }
  const codes = declared[1].match(new RegExp(contract.codePattern, 'g')) ?? [];
  if (codes.length === 0) throw new Error(`${where} declares an empty command code list.`);

  const explanationBlock = source.match(new RegExp(
    `${contract.explanationsName}[\\s\\S]*?Object\\.freeze\\(\\{([\\s\\S]*?)\\n\\}\\);`,
  ));
  if (explanationBlock === null) {
    throw new Error(`${where} no longer declares ${contract.explanationsName}.`);
  }
  const explanations = new Map();
  for (const match of explanationBlock[1].matchAll(new RegExp(
    `\\[(${contract.codePattern})\\]:\\s*\\n?\\s*'((?:[^'\\\\]|\\\\.)*)'`,
    'g',
  ))) {
    explanations.set(match[1], unescape(match[2]));
  }
  if (explanations.size !== codes.length) {
    throw new Error(
      `${where} declares ${codes.length} command codes but explains ${explanations.size}.`,
    );
  }
  return codes.map(code => {
    const explanation = explanations.get(code);
    if (explanation === undefined) {
      throw new Error(`${where} declares ${code} but gives it no explanation sentence.`);
    }
    return Object.freeze({ code, explanation });
  });
};

export const readHostCommandCodes = async (repositoryRoot) => Object.freeze(
  (await Promise.all(COMMAND_CONTRACTS.map(
    contract => readCommandContract(repositoryRoot, contract),
  ))).flat(),
);
