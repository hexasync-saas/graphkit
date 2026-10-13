import type { DiagnosticCatalogEntry } from './contracts.js';

export interface DiagnosticCatalogSnapshot {
  readonly version: string;
  readonly entries: readonly DiagnosticCatalogEntry[];
}

export interface DiagnosticCatalogHistory {
  readonly schemaVersion: 1;
  readonly snapshots: readonly DiagnosticCatalogSnapshot[];
}

export interface DiagnosticCatalogEvolutionInput {
  /** Already-released prefix. Candidate history may only append to it. */
  readonly retainedHistory: DiagnosticCatalogHistory;
  readonly proposedHistory: DiagnosticCatalogHistory;
  readonly currentVersion: string;
  readonly currentCatalogue: readonly DiagnosticCatalogEntry[];
}

export class DiagnosticCatalogEvolutionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'DiagnosticCatalogEvolutionError';
  }
}

const VERSION_PATTERN = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/u;
const CODE_PATTERN = /^[A-Z][A-Z0-9_]*$/u;
const TOPIC_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/u;

const fail = (message: string): never => {
  throw new DiagnosticCatalogEvolutionError(message);
};

const compareNumericComponents = (left: string, right: string): number => {
  if (left.length !== right.length) return left.length < right.length ? -1 : 1;
  if (left === right) return 0;
  return left < right ? -1 : 1;
};

const compareVersions = (left: string, right: string): number => {
  const leftParts = left.split('.');
  const rightParts = right.split('.');
  for (let index = 0; index < 3; index += 1) {
    const difference = compareNumericComponents(leftParts[index]!, rightParts[index]!);
    if (difference !== 0) return difference;
  }
  return 0;
};

const entriesEqual = (
  left: readonly DiagnosticCatalogEntry[],
  right: readonly DiagnosticCatalogEntry[],
): boolean => left.length === right.length
  && left.every((entry, index) =>
    entry.code === right[index]?.code && entry.topicId === right[index]?.topicId);

const assertSnapshot = (snapshot: DiagnosticCatalogSnapshot, label: string): void => {
  if (typeof snapshot?.version !== 'string' || !VERSION_PATTERN.test(snapshot.version)) {
    fail(`${label} has an invalid semantic version.`);
  }
  if (!Array.isArray(snapshot.entries) || snapshot.entries.length === 0) {
    fail(`${label} must retain at least one exact code/topic entry.`);
  }
  const codes = new Set<string>();
  for (const entry of snapshot.entries) {
    if (typeof entry?.code !== 'string' || !CODE_PATTERN.test(entry.code)
      || typeof entry.topicId !== 'string' || !TOPIC_PATTERN.test(entry.topicId)) {
      fail(`${label} contains an invalid code/topic entry.`);
    }
    if (codes.has(entry.code)) fail(`${label} reuses diagnostic code ${entry.code}.`);
    codes.add(entry.code);
  }
};

const assertHistory = (history: DiagnosticCatalogHistory, label: string): void => {
  if (history?.schemaVersion !== 1
    || !Array.isArray(history.snapshots)
    || history.snapshots.length === 0) {
    fail(`${label} must be a non-empty schemaVersion 1 catalogue history.`);
  }
  const versions = new Set<string>();
  for (const [index, snapshot] of history.snapshots.entries()) {
    assertSnapshot(snapshot, `${label} snapshot ${index}`);
    if (versions.has(snapshot.version)) fail(`${label} repeats version ${snapshot.version}.`);
    versions.add(snapshot.version);
    const previous = history.snapshots[index - 1];
    if (previous !== undefined && compareVersions(previous.version, snapshot.version) >= 0) {
      fail(`${label} versions must increase strictly.`);
    }
    if (previous !== undefined && entriesEqual(previous.entries, snapshot.entries)) {
      fail(`${label} version ${snapshot.version} does not represent a catalogue change.`);
    }
  }
};

/**
 * Enforces exact same-version identity and append-only version history. The retained prefix is an
 * input authority; generation and Markdown rendering are deliberately irrelevant to this check.
 */
export const assertDiagnosticCatalogEvolution = (
  input: DiagnosticCatalogEvolutionInput,
): void => {
  assertHistory(input.retainedHistory, 'Retained history');
  assertHistory(input.proposedHistory, 'Proposed history');
  if (!VERSION_PATTERN.test(input.currentVersion)) fail('Current catalogue version is invalid.');
  assertSnapshot(
    { version: input.currentVersion, entries: input.currentCatalogue },
    'Current catalogue',
  );

  if (input.proposedHistory.snapshots.length < input.retainedHistory.snapshots.length) {
    fail('Proposed catalogue history removes a retained snapshot.');
  }
  if (input.proposedHistory.snapshots.length > input.retainedHistory.snapshots.length + 1) {
    fail('Proposed catalogue history may append only the current snapshot.');
  }
  for (const [index, retained] of input.retainedHistory.snapshots.entries()) {
    const proposed = input.proposedHistory.snapshots[index];
    if (proposed === undefined
      || retained.version !== proposed.version
      || !entriesEqual(retained.entries, proposed.entries)) {
      fail(`Proposed catalogue history rewrites retained snapshot ${retained.version}.`);
    }
  }

  const latest = input.proposedHistory.snapshots.at(-1)!;
  if (latest.version !== input.currentVersion
    || !entriesEqual(latest.entries, input.currentCatalogue)) {
    fail(
      `Current catalogue ${input.currentVersion} must exactly match the final retained snapshot; `
      + 'rename, reuse, removal, addition, or topic movement requires a new appended version.',
    );
  }
};
