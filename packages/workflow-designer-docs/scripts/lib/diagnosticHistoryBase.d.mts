import type { DiagnosticCatalogHistory } from '../../src/diagnosticCatalogHistory.js';

type BaseInspection =
  | Readonly<{ status: 'unusable' }>
  | Readonly<{ status: 'missing' }>
  | Readonly<{ status: 'found'; text: string }>;

export declare const selectRetainedDiagnosticHistory: (input: Readonly<{
  candidates: readonly string[];
  currentVersion: string;
  proposedHistory: DiagnosticCatalogHistory;
  inspectBase: (candidate: string) => BaseInspection;
}>) => DiagnosticCatalogHistory;
