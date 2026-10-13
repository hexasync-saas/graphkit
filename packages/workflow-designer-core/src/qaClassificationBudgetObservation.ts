/** QA-only deep import; absent from the public package entry. No observer means no payload allocation. */
export type QaClassificationBudgetObserver = (kind: 'operations' | 'allocations' | 'diagnostic-details', used: number, requested: number, maximum: number, accepted: boolean) => void;
export let qaClassificationBudgetObserver: QaClassificationBudgetObserver | undefined;
export const setQaClassificationBudgetObserver = (observer: QaClassificationBudgetObserver | undefined): void => { qaClassificationBudgetObserver = observer; };
