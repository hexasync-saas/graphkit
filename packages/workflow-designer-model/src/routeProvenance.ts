import type { DerivedNextCondition } from './workflowDefinition.js';

export interface PathLink {
  readonly segment: string;
  readonly previous?: PathLink;
}

export interface ConditionLink {
  readonly source: Readonly<Record<string, unknown>>;
  readonly expression: unknown;
  readonly outcome: boolean;
  readonly label: 'YES' | 'NO';
  readonly sourcePath: PathLink;
  readonly previous?: ConditionLink;
}

export interface ObjectLink {
  readonly source: object;
  readonly previous?: ObjectLink;
}

export const appendPath = (previous: PathLink, segment: string): PathLink => ({
  segment,
  previous,
});

export const pathFrom = (tail: PathLink): readonly string[] => {
  const path: string[] = [];
  for (let current: PathLink | undefined = tail; current !== undefined; current = current.previous) {
    path.push(current.segment);
  }
  path.reverse();
  return Object.freeze(path);
};

export const conditionsFrom = (tail: ConditionLink | undefined): readonly DerivedNextCondition[] => {
  const conditions: DerivedNextCondition[] = [];
  for (let current = tail; current !== undefined; current = current.previous) {
    conditions.push(Object.freeze({
      source: current.source,
      expression: current.expression,
      outcome: current.outcome,
      label: current.label,
      sourcePath: pathFrom(current.sourcePath),
    }));
  }
  conditions.reverse();
  return Object.freeze(conditions);
};

export const containsObject = (tail: ObjectLink | undefined, source: object): boolean => {
  for (let current = tail; current !== undefined; current = current.previous) {
    if (current.source === source) return true;
  }
  return false;
};
