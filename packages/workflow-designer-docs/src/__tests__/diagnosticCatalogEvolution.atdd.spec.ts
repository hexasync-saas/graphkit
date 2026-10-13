import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  DESIGNER_DIAGNOSTIC_CATALOG,
  DESIGNER_DIAGNOSTIC_CATALOG_VERSION,
} from '@beehexa/workflow-designer-profile';
import { describe, expect, test } from 'vitest';
import { selectRetainedDiagnosticHistory } from '../../scripts/lib/diagnosticHistoryBase.mjs';
import {
  assertDiagnosticCatalogEvolution,
  DiagnosticCatalogEvolutionError,
  type DiagnosticCatalogEntry,
  type DiagnosticCatalogHistory,
} from '../index.js';

const history = JSON.parse(readFileSync(fileURLToPath(
  new URL('../../release/diagnostic-catalog-history.json', import.meta.url),
), 'utf8')) as DiagnosticCatalogHistory;
const nextVersion = `${Number(DESIGNER_DIAGNOSTIC_CATALOG_VERSION.split('.')[0]) + 1}.0.0`;
const subsequentVersion = `${Number(DESIGNER_DIAGNOSTIC_CATALOG_VERSION.split('.')[0]) + 2}.0.0`;

const assertCurrent = (
  currentCatalogue: readonly DiagnosticCatalogEntry[] = DESIGNER_DIAGNOSTIC_CATALOG,
  proposedHistory = history,
  currentVersion: string = DESIGNER_DIAGNOSTIC_CATALOG_VERSION,
): void => assertDiagnosticCatalogEvolution({
  retainedHistory: history,
  proposedHistory,
  currentVersion,
  currentCatalogue,
});

describe('Story 6.23 diagnostic catalogue evolution gate', () => {

  test.each([
    ['addition', [...DESIGNER_DIAGNOSTIC_CATALOG, {
      code: 'DESIGNER_FUTURE_ADDITION', topicId: 'onboarding',
    }]],
    ['removal', DESIGNER_DIAGNOSTIC_CATALOG.slice(1)],
    ['rename', [{
      ...DESIGNER_DIAGNOSTIC_CATALOG[0]!, code: 'DESIGNER_RENAMED_CODE',
    }, ...DESIGNER_DIAGNOSTIC_CATALOG.slice(1)]],
    ['topic move', [{
      ...DESIGNER_DIAGNOSTIC_CATALOG[0]!, topicId: 'storage',
    }, ...DESIGNER_DIAGNOSTIC_CATALOG.slice(1)]],
    ['code reuse', [{
      ...DESIGNER_DIAGNOSTIC_CATALOG[0]!, code: DESIGNER_DIAGNOSTIC_CATALOG[1]!.code,
    }, ...DESIGNER_DIAGNOSTIC_CATALOG.slice(1)]],
  ] as const)('rejects same-version %s', (_name, mutatedCatalogue) => {
    expect(() => assertCurrent(mutatedCatalogue)).toThrow(DiagnosticCatalogEvolutionError);
  });

  test('accepts a changed catalogue only as a new appended version', () => {
    const nextEntries = [...DESIGNER_DIAGNOSTIC_CATALOG, {
      code: 'DESIGNER_FUTURE_ADDITION', topicId: 'onboarding',
    }];
    const proposed: DiagnosticCatalogHistory = {
      schemaVersion: 1,
      snapshots: [...history.snapshots, { version: nextVersion, entries: nextEntries }],
    };
    expect(() => assertCurrent(nextEntries, proposed, nextVersion)).not.toThrow();
    expect(() => assertCurrent(nextEntries, history, nextVersion))
      .toThrow(DiagnosticCatalogEvolutionError);
  });

  test('rejects removal or rewriting of any retained history snapshot', () => {
    const nextEntries = [...DESIGNER_DIAGNOSTIC_CATALOG, {
      code: 'DESIGNER_FUTURE_ADDITION', topicId: 'onboarding',
    }];
    const removed: DiagnosticCatalogHistory = {
      schemaVersion: 1,
      snapshots: [{ version: nextVersion, entries: nextEntries }],
    };
    expect(() => assertCurrent(nextEntries, removed, nextVersion))
      .toThrow(DiagnosticCatalogEvolutionError);

    const rewritten: DiagnosticCatalogHistory = {
      schemaVersion: 1,
      snapshots: [
        { ...history.snapshots[0]!, entries: [{
          ...history.snapshots[0]!.entries[0]!, topicId: 'storage',
        }, ...history.snapshots[0]!.entries.slice(1)] },
        ...history.snapshots.slice(1),
        { version: nextVersion, entries: nextEntries },
      ],
    };
    expect(() => assertCurrent(nextEntries, rewritten, nextVersion))
      .toThrow(DiagnosticCatalogEvolutionError);
  });

  test('compares arbitrarily large semantic-version components exactly', () => {
    const retainedEntries: readonly DiagnosticCatalogEntry[] = [{
      code: 'DESIGNER_BOUNDARY_FIRST',
      topicId: 'onboarding',
    }];
    const currentEntries: readonly DiagnosticCatalogEntry[] = [
      ...retainedEntries,
      { code: 'DESIGNER_BOUNDARY_SECOND', topicId: 'onboarding' },
    ];
    const retained: DiagnosticCatalogHistory = {
      schemaVersion: 1,
      snapshots: [{
        version: '900719925474099299999999999999999999.0.0',
        entries: retainedEntries,
      }],
    };
    const proposed: DiagnosticCatalogHistory = {
      schemaVersion: 1,
      snapshots: [...retained.snapshots, {
        version: '900719925474099300000000000000000000.0.0',
        entries: currentEntries,
      }],
    };
    expect(() => assertDiagnosticCatalogEvolution({
      retainedHistory: retained,
      proposedHistory: proposed,
      currentVersion: '900719925474099300000000000000000000.0.0',
      currentCatalogue: currentEntries,
    })).not.toThrow();
  });

  test('rejects fabricated intermediate snapshots in one proposal', () => {
    const intermediateEntries: readonly DiagnosticCatalogEntry[] = [
      ...DESIGNER_DIAGNOSTIC_CATALOG,
      { code: 'DESIGNER_INTERMEDIATE', topicId: 'onboarding' },
    ];
    const currentEntries: readonly DiagnosticCatalogEntry[] = [
      ...intermediateEntries,
      { code: 'DESIGNER_CURRENT', topicId: 'onboarding' },
    ];
    const proposed: DiagnosticCatalogHistory = {
      schemaVersion: 1,
      snapshots: [
        ...history.snapshots,
        { version: nextVersion, entries: intermediateEntries },
        { version: subsequentVersion, entries: currentEntries },
      ],
    };
    expect(() => assertDiagnosticCatalogEvolution({
      retainedHistory: history,
      proposedHistory: proposed,
      currentVersion: subsequentVersion,
      currentCatalogue: currentEntries,
    })).toThrow(DiagnosticCatalogEvolutionError);
  });

  test('requires a usable prior base before accepting same-version history', () => {
    const retained = history.snapshots[0]!;
    const rewritten: DiagnosticCatalogHistory = {
      schemaVersion: 1,
      snapshots: [{
        ...retained,
        entries: [{
          ...retained.entries[0]!,
          topicId: 'storage',
        }, ...retained.entries.slice(1)],
      }],
    };
    expect(() => selectRetainedDiagnosticHistory({
      candidates: ['unusable-base'],
      currentVersion: DESIGNER_DIAGNOSTIC_CATALOG_VERSION,
      proposedHistory: rewritten,
      inspectBase: () => ({ status: 'unusable' }),
    })).toThrow(/No usable prior base/u);
    expect(() => selectRetainedDiagnosticHistory({
      candidates: ['prior-without-history'],
      currentVersion: DESIGNER_DIAGNOSTIC_CATALOG_VERSION,
      proposedHistory: history,
      inspectBase: () => ({ status: 'missing' }),
    })).toThrow(/history is missing/u);
  });
});
