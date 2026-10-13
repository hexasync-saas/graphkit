export const MINIMUM_COLD_SAMPLES: 5;
export const DEFAULT_COLD_SAMPLES: 9;
export const COLD_SAMPLES_ENV: 'BWD_COLD_SAMPLES';
export function resolveColdSampleCount(env?: Readonly<Record<string, string | undefined>>): number;
export function percentile(values: readonly number[], fraction: number): number | null;
export interface SeriesSummary {
  min: number;
  median: number | null;
  p95: number | null;
  max: number;
}
export function summarizeSeries(values: readonly number[]): SeriesSummary | null;
export interface ColdActivationRun {
  cold?: { measured?: boolean; milliseconds?: number | null; p95?: number | null };
  baseline?: {
    measured?: boolean;
    isolated?: boolean;
    milliseconds?: number | null;
    reason?: string | null;
    extensionId?: string;
    vscodeVersion?: string;
  };
}
export interface ColdActivationSample {
  run: number;
  measured: boolean;
  coldMilliseconds: number | null;
  baselineMilliseconds: number | null;
  marginalMilliseconds: number | null;
  baselineIsolated: boolean;
  baselineReason: string | null;
  coldReason: string | null;
}
export function aggregateColdActivation(
  runs: readonly ColdActivationRun[],
  options?: { capMilliseconds?: number },
): {
  cold: {
    measured: boolean;
    sampleCount: number;
    usableSampleCount: number;
    minimumSampleCount: number;
    p95: number | null;
    enforces: string;
    capMilliseconds: number;
    rawMilliseconds: SeriesSummary | null;
    baselineMilliseconds: SeriesSummary | null;
    marginalMilliseconds: SeriesSummary | null;
    samples: ColdActivationSample[];
    unmeasuredReasons: string[];
  };
  hostBaselineMilliseconds: {
    measured: boolean;
    isolated: boolean;
    extensionId: string | null;
    milliseconds: number | null;
    sampleCount: number;
    samples: { run: number; milliseconds: number | null }[];
    distribution: SeriesSummary | null;
    vscodeVersion: string | null;
    reason: string | null;
  };
};
