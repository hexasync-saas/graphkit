/** QA-only deep import; not exported from the public package entry. */
export type QaProjectionObserver = (milliseconds: number) => void;
export let qaProjectionObserver: QaProjectionObserver | undefined;
export const setQaProjectionObserver = (observer: QaProjectionObserver | undefined): void => { qaProjectionObserver = observer; };
