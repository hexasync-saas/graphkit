/** QA-only deep import; deliberately absent from the public package entry. */
export type QaPipelineObserver = (phase: string, milliseconds: number) => void;
export let qaPipelineObserver: QaPipelineObserver | undefined;
export const setQaPipelineObserver = (value: QaPipelineObserver | undefined): void => { qaPipelineObserver = value; };
export const endQaPipelinePhase = (phase: string, started: number): void => {
  if (qaPipelineObserver !== undefined) qaPipelineObserver(phase, performance.now() - started);
};
