// Day context: the other bookings on a date, in the form the day solver takes.
import type { DayBooking, EngineContext } from "./types";
import { formatDateDE, isWeekend, weekdayName } from "./time";
import { crewOf, type DayRules, type SolverBooking } from "./solver";
import { usesYards } from "./yards";
import { activeRules, allowedTogether, candidatesFor } from "./candidates";

export function dayRules(ctx: EngineContext, date: string, fixedIds: string[]): DayRules {
  return {
    date,
    crews: ctx.crews ?? [],
    rules: activeRules(ctx),
    reliefCap: ctx.config.second_crew_enabled ? ctx.config.relief_crews_per_day ?? 2 : 0,
    reliefCapByYard: usesYards(ctx) ? Object.fromEntries(ctx.yards!.map((y) => [y.id, ctx.config.second_crew_enabled ? y.relief_crews : 0])) : undefined,
    fixedIds,
  };
}

export function othersOn(ctx: EngineContext, date: string, selfId?: string): DayBooking[] {
  const list = (ctx.bookings ?? []).filter((b) => b.event_date === date && b.id !== selfId);
  if (ctx.occupiedTruckIds.length && !ctx.bookings)
    list.push({ id: "__occupied", event_date: date, input: null, truckIds: ctx.occupiedTruckIds, locked: true });
  return list;
}

export function toSolver(others: DayBooking[], ctx: EngineContext): { flex: SolverBooking[]; fixedIds: string[]; zero: string[] } {
  const flex: SolverBooking[] = [];
  const fixedIds: string[] = [];
  const zero: string[] = [];
  for (const o of others) {
    if (!o.input) {
      fixedIds.push(...o.truckIds);
      continue;
    }
    const c = candidatesFor(o.input, ctx).cands;
    if (!c.length) zero.push(o.id);
    flex.push({ id: o.id, cands: c, current: o.truckIds, locked: o.locked, isNew: false });
  }
  return { flex, fixedIds, zero };
}

/** Messages for trucks that can't come because locked/fixed bookings hold them or their crew. */
export function occupancyExclusions(ctx: EngineContext, date: string, others: DayBooking[]): { name: string; reason: string }[] {
  const held = new Set(others.filter((o) => o.locked).flatMap((o) => o.truckIds));
  const byId = new Map(ctx.trucks.map((t) => [t.id, t]));
  const dateDE = formatDateDE(date);
  const out: { name: string; reason: string }[] = [];
  for (const t of ctx.trucks) {
    if (t.status === "retired") continue;
    if (held.has(t.id)) {
      out.push({ name: t.name, reason: `${t.name} is already booked on ${dateDE}` });
      continue;
    }
    for (const r of activeRules(ctx)) {
      if (!r.truck_ids.includes(t.id)) continue;
      const busy = r.truck_ids.find((id) => id !== t.id && held.has(id));
      if (!busy || allowedTogether(ctx, t.id, busy)) continue;
      const partner = byId.get(busy)?.name ?? "a partner truck";
      if (r.rule_type === "never_same_day") out.push({ name: t.name, reason: `${partner} is already out on ${dateDE}, so ${t.name} can't come (${r.description})` });
      else if (r.rule_type === "max_one_of_group_on_weekend_day" && isWeekend(date))
        out.push({ name: t.name, reason: `${weekdayName(date)} ${dateDE}: ${partner} is already out, so ${t.name} can't come (${r.description})` });
      else continue;
      break;
    }
    if (!out.some((x) => x.name === t.name) && ctx.crews) {
      const crew = crewOf(t.id, date, ctx.crews);
      const mate = [...held].find((id) => crewOf(id, date, ctx.crews!) === crew);
      if (mate) out.push({ name: t.name, reason: `${t.name}'s crew is already working with ${byId.get(mate)?.name} on ${dateDE}` });
    }
  }
  return out;
}
