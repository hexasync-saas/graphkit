import type { JsonataEvaluationTier } from './jsonataEvaluator.js';

export interface JsonataGraphMetrics {
  readonly nodes: number;
  readonly routes: number;
  readonly depth: number;
}

/** @internal Selects one bounded evaluator deadline from the complete recursive workflow graph. */
export const jsonataEvaluationTier = (
  metrics: JsonataGraphMetrics,
): JsonataEvaluationTier => {
  if (metrics.nodes <= 100 && metrics.routes <= 200 && metrics.depth <= 4) return 'T1';
  if (metrics.nodes <= 500 && metrics.routes <= 1_000 && metrics.depth <= 8) return 'T2';
  return 'T3';
};
