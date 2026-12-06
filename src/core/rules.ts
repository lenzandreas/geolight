/**
 * Turning traced light into game outcomes. Goals are pluggable: register a new
 * goal type to add modes (e.g. "light at least N of M targets", timed goals).
 */
import { getType } from './registry';
import type { TargetStatus } from './targets';
import type { TraceResult } from './tracer';
import type { Entity } from './types';

export interface Evaluation {
  won: boolean;
  targets: TargetStatus[];
}

export interface GoalDef {
  type: string;
  [key: string]: unknown;
}

export type GoalRule = (targets: TargetStatus[], goal: GoalDef) => boolean;

const goals = new Map<string, GoalRule>();
export function registerGoal(type: string, rule: GoalRule): void {
  goals.set(type, rule);
}

registerGoal('allTargets', (targets) => targets.length > 0 && targets.every((t) => t.ok));
/** Light at least `count` sinks while no sensor triggers. */
registerGoal('anyTargets', (targets, goal) => {
  if (targets.some((t) => t.kind === 'sensor' && !t.ok)) return false;
  return targets.filter((t) => t.kind === 'sink' && t.ok).length >= ((goal.count as number) ?? 1);
});

export function evaluate(entities: Entity[], result: TraceResult, goal: GoalDef = { type: 'allTargets' }): Evaluation {
  const targets: TargetStatus[] = [];
  for (const e of entities) {
    const s = getType(e.type).status?.(e, result);
    if (s) targets.push(s);
  }
  const rule = goals.get(goal.type) ?? goals.get('allTargets')!;
  return { won: rule(targets, goal), targets };
}
