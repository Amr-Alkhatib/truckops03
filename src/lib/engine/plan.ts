// Re-plan an existing day (after cancellations, fleet/rule/doc/price changes).
import type { EngineContext } from "./types";
import { formatDateDE } from "./time";
import { planExistingDay } from "./solver";
import { candidatesFor } from "./candidates";
import { dayRules, othersOn, toSolver } from "./day";

export interface DayPlan {
  assign: Record<string, string[]>;
  changed: string[];
  conflicts: { id: string; reason: string }[];
}

export function planDay(date: string, ctx: EngineContext): DayPlan {
  const others = othersOn(ctx, date);
  const { flex, fixedIds, zero } = toSolver(others, ctx);
  const day = dayRules(ctx, date, fixedIds);
  const reasons: Record<string, string> = {};
  for (const id of zero) {
    const b = others.find((o) => o.id === id)!;
    reasons[id] = candidatesFor(b.input!, ctx).failures.map((f) => f.message).join(" ") || "No truck combination fits this event any more.";
  }
  const lockedBad = flex.filter((f) => f.locked && f.current && !f.cands.some((c) => [...c.ids].sort().join() === [...f.current!].sort().join()));
  for (const f of lockedBad) reasons[f.id] ??= "Its assigned trucks no longer satisfy the rules (locked booking — trucks can't be moved automatically).";
  const solvable = flex.filter((f) => !reasons[f.id]);
  const { result, conflicts } = planExistingDay(solvable, day);
  for (const id of conflicts) reasons[id] = `Can't fit alongside the other bookings on ${formatDateDE(date)} (trucks, crews or relief crews exhausted).`;
  const assign: Record<string, string[]> = {};
  for (const [id, c] of Object.entries(result.choice)) assign[id] = c.ids;
  return { assign, changed: result.changed, conflicts: Object.entries(reasons).map(([id, reason]) => ({ id, reason })) };
}
