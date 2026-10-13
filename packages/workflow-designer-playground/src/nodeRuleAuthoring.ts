/**
 * Story 9.8 — the framework-free node classification rule authoring command layer. A command is one thing a designer
 * asks of the Node Rule Studio; planning turns it into exactly ONE candidate `DesignerProfile`, validated by the
 * profile contract (`compileDesignerProfile`) before anything is applied, so an invalid value is refused at the
 * control that produced it — with its reason — rather than accepted and failed at save.
 *
 * The matcher fields, result fields and JSONata bounds are the published contract's own
 * (`DESIGNER_NODE_RULE_MATCH_FIELDS`, `DESIGNER_NODE_RULE_RESULT_FIELDS`, `DESIGNER_PROFILE_LIMITS`); nothing is
 * restated. Rule order is semantic (it is each rule's declaration index), so rules are never sorted; each rule is
 * re-serialized canonically, so a replayed command sequence yields byte-identical profiles. JSONata syntax is not
 * pre-parsed here: the compiler evaluates it, and a failed evaluation is shown by the trace with its fallback.
 */
import {
  DESIGNER_DIAGNOSTIC_SCHEMA_VERSION,
  DESIGNER_NODE_RULE_MATCH_FIELDS,
  DESIGNER_NODE_RULE_RESULT_FIELDS,
  DESIGNER_PROFILE_LIMITS,
  DesignerProfileValidationError,
  compileDesignerProfile,
  type DesignerDiagnostic,
  type DesignerNodeClassification,
  type DesignerNodeRuleDeclaration,
  type DesignerNodeRuleExactValue,
  type DesignerProfile,
  type DesignerProfileJsonValue,
} from '@beehexa/workflow-designer-core';
import { PLAYGROUND_CANVAS_AUTHORING_REFUSED } from './canvasAuthoring.js';

/** A simple rule matches declared step fields exactly; a JSONata rule classifies through a bounded expression. */
export type PlaygroundNodeRuleMatcherKind = 'simple' | 'jsonata';

export type PlaygroundNodeRuleAuthoringCommand =
  /**
   * Appends an enabled priority-0 rule: a simple rule matches `rootStep: true` and resolves to the `default` shape;
   * a JSONata rule's classifier is `{"shapeId":"default"}`.
   */
  | Readonly<{ readonly kind: 'createNodeRule'; readonly ruleId: string; readonly matcherKind: string }>
  /** Moves the rule one place earlier or later, which changes its declaration index. */
  | Readonly<{ readonly kind: 'moveNodeRule'; readonly ruleId: string; readonly direction: 'up' | 'down' }>
  | Readonly<{ readonly kind: 'setNodeRuleEnabled'; readonly ruleId: string; readonly enabled: boolean }>
  | Readonly<{ readonly kind: 'setNodeRulePriority'; readonly ruleId: string; readonly priority: number }>
  | Readonly<{
      readonly kind: 'setNodeRuleMatcherField';
      readonly ruleId: string;
      readonly field: string;
      readonly value: DesignerNodeRuleExactValue;
    }>
  /** Refused when it would leave a simple rule with no predicate. */
  | Readonly<{ readonly kind: 'removeNodeRuleMatcherField'; readonly ruleId: string; readonly field: string }>
  /** `null` removes an optional result field; `shapeId` is required. */
  | Readonly<{
      readonly kind: 'setNodeRuleResultField';
      readonly ruleId: string;
      readonly field: string;
      readonly value: string | null;
    }>
  | Readonly<{ readonly kind: 'setNodeRuleClassifier'; readonly ruleId: string; readonly expression: string }>
  | Readonly<{ readonly kind: 'deleteNodeRule'; readonly ruleId: string }>;

/**
 * Which part of a command a refusal is about, so an editor marks the control that produced it. `rule` is the rule as
 * a whole (an undeclared rule, or a refusal the session reports after planning).
 */
export type PlaygroundNodeRuleAuthoringField =
  | 'rule'
  | 'ruleId'
  | 'matcherKind'
  | 'position'
  | 'enabled'
  | 'priority'
  | 'matcher'
  | 'result'
  | 'expression';

export type PlaygroundNodeRuleAuthoringPlan =
  | Readonly<{
      readonly ok: true;
      /** The complete candidate portable profile, already accepted by `compileDesignerProfile`. */
      readonly profile: DesignerProfile;
      /** `true` when the candidate equals the current profile, so applying it would record an empty entry. */
      readonly unchanged: boolean;
      readonly announcement: string;
      readonly attempt: string;
    }>
  | Readonly<{
      readonly ok: false;
      readonly attempt: string;
      readonly field: PlaygroundNodeRuleAuthoringField;
      readonly diagnostic: DesignerDiagnostic;
    }>;

const NEW_RULE_SHAPE_ID = 'default';
const NEW_RULE_EXPRESSION = '{"shapeId":"default"}';
const PRIORITY_TEXT = `Priority must be a whole number from ${Number.MIN_SAFE_INTEGER} to ${Number.MAX_SAFE_INTEGER}.`;
const UTF8 = new TextEncoder();

class NodeRuleAuthoringRefusal extends Error {
  public constructor(message: string, public readonly field: PlaygroundNodeRuleAuthoringField) {
    super(message);
  }
}

const refuse = (message: string, field: PlaygroundNodeRuleAuthoringField): never => {
  throw new NodeRuleAuthoringRefusal(message, field);
};

const quoted = (value: string): string => `"${value}"`;

type MutableResult = { -readonly [Key in keyof DesignerNodeClassification]: DesignerNodeClassification[Key] };

type MutableRule = {
  id: string;
  enabled: boolean;
  priority: number;
  description?: string;
  matcher?: Record<string, DesignerProfileJsonValue>;
  result?: MutableResult;
  expression?: string;
};

const mutableRule = (declaration: DesignerNodeRuleDeclaration): MutableRule => {
  const rule: MutableRule = { id: declaration.id, enabled: declaration.enabled, priority: declaration.priority };
  if (declaration.description !== undefined) rule.description = declaration.description;
  if (declaration.classifier !== undefined) {
    rule.expression = declaration.classifier.expression;
    return rule;
  }
  rule.matcher = { ...(declaration.matcher as Readonly<Record<string, DesignerProfileJsonValue>>) };
  rule.result = { ...declaration.result };
  return rule;
};

/**
 * Re-serializes one rule canonically: common fields, then matcher predicates in published field order (any
 * unsupported predicate the profile already carried is kept, after them, by name), then result fields in published
 * order — or the classifier.
 */
const canonicalRule = (rule: MutableRule): DesignerNodeRuleDeclaration => {
  const common = {
    id: rule.id,
    enabled: rule.enabled,
    priority: rule.priority,
    ...(rule.description === undefined ? {} : { description: rule.description }),
  };
  if (rule.expression !== undefined) {
    return { ...common, classifier: { language: 'jsonata', expression: rule.expression } };
  }
  const source = rule.matcher ?? {};
  const matcher: Record<string, DesignerProfileJsonValue> = {};
  const published = DESIGNER_NODE_RULE_MATCH_FIELDS as readonly string[];
  for (const field of published) if (Object.hasOwn(source, field)) matcher[field] = source[field]!;
  for (const field of Object.keys(source).filter(key => !published.includes(key)).sort()) matcher[field] = source[field]!;
  const result: Record<string, string> = {};
  for (const field of DESIGNER_NODE_RULE_RESULT_FIELDS) {
    const value = rule.result?.[field];
    if (value !== undefined) result[field] = value;
  }
  return { ...common, matcher, result } as unknown as DesignerNodeRuleDeclaration;
};

const ATTEMPTS: Readonly<Record<PlaygroundNodeRuleAuthoringCommand['kind'], string>> = Object.freeze({
  createNodeRule: 'create the rule',
  moveNodeRule: 'move the rule',
  setNodeRuleEnabled: 'enable or disable the rule',
  setNodeRulePriority: 'set the rule priority',
  setNodeRuleMatcherField: 'set the rule matcher',
  removeNodeRuleMatcherField: 'clear the rule matcher',
  setNodeRuleResultField: 'set the rule result',
  setNodeRuleClassifier: 'set the JSONata classifier',
  deleteNodeRule: 'delete the rule',
});

/** The field a contract refusal is reported against, for each command. */
const CONTRACT_FIELDS: Readonly<Record<PlaygroundNodeRuleAuthoringCommand['kind'], PlaygroundNodeRuleAuthoringField>> =
  Object.freeze({
    createNodeRule: 'ruleId',
    moveNodeRule: 'position',
    setNodeRuleEnabled: 'enabled',
    setNodeRulePriority: 'priority',
    setNodeRuleMatcherField: 'matcher',
    removeNodeRuleMatcherField: 'matcher',
    setNodeRuleResultField: 'result',
    setNodeRuleClassifier: 'expression',
    deleteNodeRule: 'rule',
  });

const isExactValue = (value: unknown): value is DesignerNodeRuleExactValue => value === null
  || typeof value === 'string'
  || typeof value === 'boolean'
  || (typeof value === 'number' && Number.isFinite(value));

const planOne = (
  profile: DesignerProfile,
  command: PlaygroundNodeRuleAuthoringCommand,
): Readonly<{ rules: MutableRule[]; announcement: string }> => {
  const rules = (profile.nodeRules ?? []).map(mutableRule);
  const indexOf = (ruleId: string): number => {
    const index = typeof ruleId === 'string' ? rules.findIndex(rule => rule.id === ruleId) : -1;
    if (index < 0) refuse(`Node rule ${quoted(String(ruleId))} is not declared.`, 'rule');
    return index;
  };
  /** The rule's matcher and result, refused when the rule classifies through JSONata instead. */
  const simple = (ruleId: string, field: 'matcher' | 'result'): Required<Pick<MutableRule, 'matcher' | 'result'>> => {
    const rule = rules[indexOf(ruleId)]!;
    if (rule.matcher === undefined || rule.result === undefined) {
      refuse(`Rule ${quoted(ruleId)} is a JSONata rule; it classifies through its classifier, not ${field === 'matcher'
        ? 'declared-field matchers' : 'a declared result'}.`, field);
    }
    return rule as Required<Pick<MutableRule, 'matcher' | 'result'>>;
  };

  switch (command.kind) {
    case 'createNodeRule': {
      const ruleId = command.ruleId;
      if (typeof ruleId !== 'string' || ruleId.trim().length === 0) refuse('Enter a rule ID for the new rule.', 'ruleId');
      if (ruleId !== ruleId.trim()) refuse('A rule ID must not start or end with spaces.', 'ruleId');
      if (rules.some(rule => rule.id === ruleId)) refuse(`Rule ${quoted(ruleId)} already exists; choose another rule ID.`, 'ruleId');
      const kind = command.matcherKind;
      if (kind === 'simple') {
        rules.push({ id: ruleId, enabled: true, priority: 0, matcher: { rootStep: true }, result: { shapeId: NEW_RULE_SHAPE_ID } });
      } else if (kind === 'jsonata') {
        rules.push({ id: ruleId, enabled: true, priority: 0, expression: NEW_RULE_EXPRESSION });
      } else {
        refuse('A node rule is simple (declared-field matchers) or jsonata (a JSONata classifier).', 'matcherKind');
      }
      return { rules, announcement: `Created ${kind} rule ${quoted(ruleId)} at position ${rules.length} with priority 0.` };
    }
    case 'moveNodeRule': {
      const index = indexOf(command.ruleId);
      const direction = command.direction;
      if (direction !== 'up' && direction !== 'down') refuse('A rule moves up or down.', 'position');
      const target = direction === 'up' ? index - 1 : index + 1;
      if (target < 0) refuse(`Rule ${quoted(command.ruleId)} is already first.`, 'position');
      if (target >= rules.length) refuse(`Rule ${quoted(command.ruleId)} is already last.`, 'position');
      const [moved] = rules.splice(index, 1);
      rules.splice(target, 0, moved!);
      return {
        rules,
        announcement: `Moved ${quoted(command.ruleId)} ${direction}; it is now rule ${target + 1} of ${rules.length}.`,
      };
    }
    case 'setNodeRuleEnabled': {
      const rule = rules[indexOf(command.ruleId)]!;
      if (typeof command.enabled !== 'boolean') refuse('Enabled must be true or false.', 'enabled');
      rule.enabled = command.enabled;
      return { rules, announcement: `${quoted(command.ruleId)} is now ${command.enabled ? 'enabled' : 'disabled'}.` };
    }
    case 'setNodeRulePriority': {
      const rule = rules[indexOf(command.ruleId)]!;
      if (!Number.isSafeInteger(command.priority)) refuse(PRIORITY_TEXT, 'priority');
      rule.priority = command.priority;
      return { rules, announcement: `Set the priority of ${quoted(command.ruleId)} to ${command.priority}.` };
    }
    case 'setNodeRuleMatcherField':
    case 'removeNodeRuleMatcherField': {
      const rule = simple(command.ruleId, 'matcher');
      const field = command.field;
      if (!(DESIGNER_NODE_RULE_MATCH_FIELDS as readonly string[]).includes(field)) {
        refuse(`Matcher field ${quoted(String(field))} is not a declared step field; choose `
          + `${DESIGNER_NODE_RULE_MATCH_FIELDS.join(', ')}.`, 'matcher');
      }
      if (command.kind === 'removeNodeRuleMatcherField') {
        delete rule.matcher[field];
        if (Object.keys(rule.matcher).length === 0) {
          refuse('A simple rule needs at least one matcher field; set another field before clearing this one.', 'matcher');
        }
        return { rules, announcement: `${quoted(command.ruleId)} no longer matches on ${field}.` };
      }
      if (!isExactValue(command.value)) refuse(`Matcher ${field} must be a string, a number, true, false or null.`, 'matcher');
      rule.matcher[field] = command.value;
      return { rules, announcement: `${quoted(command.ruleId)} now matches ${field} = ${JSON.stringify(command.value)}.` };
    }
    case 'setNodeRuleResultField': {
      const rule = simple(command.ruleId, 'result');
      const field = command.field as keyof MutableResult;
      if (!(DESIGNER_NODE_RULE_RESULT_FIELDS as readonly string[]).includes(field)) {
        refuse(`Result field ${quoted(String(field))} is not a declared result field; choose `
          + `${DESIGNER_NODE_RULE_RESULT_FIELDS.join(', ')}.`, 'result');
      }
      const value = command.value;
      if (field === 'shapeId') {
        const shapeIds = Object.keys(profile.shapes ?? {}).sort();
        if (typeof value !== 'string' || !shapeIds.includes(value)) {
          refuse(`Shape ${quoted(String(value))} is not declared; choose ${shapeIds.join(', ')}.`, 'result');
        }
        rule.result.shapeId = value!;
        return { rules, announcement: `${quoted(command.ruleId)} now resolves to shape ${quoted(value!)}.` };
      }
      if (value === null) {
        delete rule.result[field];
        return { rules, announcement: `Removed result ${field} of ${quoted(command.ruleId)}.` };
      }
      if (typeof value !== 'string' || value.trim().length === 0) {
        refuse(`Result ${field} must not be blank; leave the field empty to remove it.`, 'result');
      }
      rule.result[field] = value;
      return { rules, announcement: `Set result ${field} of ${quoted(command.ruleId)} to ${quoted(value)}.` };
    }
    case 'setNodeRuleClassifier': {
      const rule = rules[indexOf(command.ruleId)]!;
      if (rule.expression === undefined) {
        refuse(`Rule ${quoted(command.ruleId)} is a simple rule; it classifies through declared-field matchers, `
          + 'not a JSONata classifier.', 'expression');
      }
      const expression = command.expression;
      if (typeof expression !== 'string' || expression.trim().length === 0) {
        refuse(`Enter a JSONata expression; it returns a classification such as ${NEW_RULE_EXPRESSION}.`, 'expression');
      }
      const bytes = UTF8.encode(expression).byteLength;
      if (bytes > DESIGNER_PROFILE_LIMITS.maxExpressionBytes) {
        refuse(`The JSONata expression is ${bytes} UTF-8 bytes; the limit is ${DESIGNER_PROFILE_LIMITS.maxExpressionBytes}.`,
          'expression');
      }
      rule.expression = expression;
      return { rules, announcement: `Set the JSONata classifier of ${quoted(command.ruleId)}.` };
    }
    case 'deleteNodeRule': {
      rules.splice(indexOf(command.ruleId), 1);
      return { rules, announcement: `Deleted rule ${quoted(command.ruleId)}.` };
    }
  }
  return refuse('The node rule command is not valid.', 'rule');
};

/**
 * Plans one node rule command against the current portable profile. A refusal names the reason and the field before
 * anything is applied; an accepted plan is one complete candidate profile the contract has already accepted.
 */
export const planPlaygroundNodeRuleAuthoringEdit = (
  profile: DesignerProfile,
  command: PlaygroundNodeRuleAuthoringCommand,
): PlaygroundNodeRuleAuthoringPlan => {
  const known = Object.hasOwn(ATTEMPTS, command?.kind ?? '');
  const attempt = known ? ATTEMPTS[command.kind] : 'edit the rule';
  try {
    const planned = planOne(profile, command);
    const nodeRules = planned.rules.map(canonicalRule);
    const candidate: DesignerProfile = { ...profile, nodeRules };
    try {
      compileDesignerProfile(candidate);
    } catch (error) {
      throw new NodeRuleAuthoringRefusal(error instanceof DesignerProfileValidationError
        ? `${error.message} (${error.code} at ${error.path})`
        : 'The profile contract refused the node rule edit.', known ? CONTRACT_FIELDS[command.kind] : 'rule');
    }
    const unchanged = JSON.stringify(nodeRules)
      === JSON.stringify((profile.nodeRules ?? []).map(rule => canonicalRule(mutableRule(rule))));
    return Object.freeze({ ok: true, profile: candidate, unchanged, announcement: planned.announcement, attempt });
  } catch (error) {
    const refusal = error instanceof NodeRuleAuthoringRefusal
      ? error
      : new NodeRuleAuthoringRefusal('The node rule command is not valid.', 'rule');
    return Object.freeze({
      ok: false,
      attempt,
      field: refusal.field,
      diagnostic: Object.freeze({
        schemaVersion: DESIGNER_DIAGNOSTIC_SCHEMA_VERSION,
        id: JSON.stringify([PLAYGROUND_CANVAS_AUTHORING_REFUSED, 'node-rule', attempt, refusal.message]),
        code: PLAYGROUND_CANVAS_AUTHORING_REFUSED,
        severity: 'error',
        phase: 'profile',
        workflowPath: Object.freeze([]),
        sourcePath: Object.freeze(['$["nodeRules"]']),
        safeMessage: refusal.message,
        safeDetails: Object.freeze({ command: attempt, field: refusal.field }),
      }) as DesignerDiagnostic,
    });
  }
};
