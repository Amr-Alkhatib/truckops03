// Single-booking candidate generation: which truck combinations can serve one event,
// and why every other truck is excluded.
import type { EngineContext, EventInput, Issue, Town, Truck } from "./types";
import { durationMinutes, formatDateDE, isInBlackout, isWeekend, weekdayName } from "./time";
import { crewClash, type Candidate } from "./solver";
import { docExpiredOn, findTown, permitFee } from "./pricing";
import { truckKm, usesYards, yardDistanceSummary, yardOf, yardOpenOn } from "./yards";

export interface Prepared {
  input: EventInput;
  ctx: EngineContext;
  town: Town | undefined;
  generatorsAllowed: boolean;
  maxVehicles: number;
  espresso: Truck | null;
}

export function activeRules(ctx: EngineContext) {
  return ctx.rules.filter((r) => r.active);
}

export function allowedTogether(ctx: EngineContext, a: string, b: string) {
  return activeRules(ctx).some((r) => r.rule_type === "allowed_together" && r.truck_ids.includes(a) && r.truck_ids.includes(b));
}

/** Static reason a truck can't come to this event (independent of other bookings). */
export function staticExclusion(t: Truck, p: Prepared): string | null {
  const { input, ctx } = p;
  const date = formatDateDE(input.event_date);
  if (t.status === "retired") return `${t.name} is retired`;
  if (t.available_from && input.event_date < t.available_from) {
    const y = usesYards(ctx) ? ctx.yards!.find((yy) => yy.active_from && yy.active_from === t.available_from) : null;
    return y ? `Our ${y.name} opens on ${formatDateDE(y.active_from)} — ${t.name} can serve events from then` : `${t.name} joins our fleet on ${formatDateDE(t.available_from)}`;
  }
  if (t.available_to && input.event_date > t.available_to) return `${t.name} is no longer available after ${formatDateDE(t.available_to)}`;
  if (usesYards(ctx)) {
    const y = yardOf(ctx, t.id, input.event_date);
    if (!y) {
      const next = (ctx.truckYards ?? []).filter((x) => x.truck_id === t.id && x.valid_from > input.event_date).sort((a, b) => a.valid_from.localeCompare(b.valid_from))[0];
      const ny = next && ctx.yards!.find((yy) => yy.id === next.yard_id);
      return ny ? `Our ${ny.name} opens on ${formatDateDE(next.valid_from)} — ${t.name} can serve events from then` : `${t.name} isn't assigned to a yard on ${date}`;
    }
    if (!yardOpenOn(y, input.event_date)) return y.active_from ? `Our ${y.name} opens on ${formatDateDE(y.active_from)} — ${t.name} can serve events from then` : `Our ${y.name} is closed`;
    const km = truckKm(ctx, input, t);
    if (km == null) return `${t.name}: road distance from our ${y.name} isn't available`;
    if (km > ctx.config.max_distance_km) return `${t.name} would travel ${km.toFixed(1)} km from our ${y.name} — we go max ${ctx.config.max_distance_km} km`;
  }
  for (const r of activeRules(ctx)) {
    if (!r.truck_ids.includes(t.id)) continue;
    if (r.rule_type === "never_assign") return `${t.name} is never assignable (${r.description})`;
    if (r.rule_type === "min_clearance_route") {
      const min = Number(r.params?.min_clearance_m ?? t.height_m);
      if (input.clearance_m != null && input.clearance_m < min)
        return `${t.name} needs at least ${min} m clearance — your venue has ${input.clearance_m} m`;
    }
  }
  const bo = ctx.blackouts.find((b) => b.truck_id === t.id && isInBlackout(input.event_date, b));
  if (bo) return `${t.name} is unavailable on ${date} (${bo.reason || "blackout"})`;
  if (input.clearance_m != null && t.height_m > input.clearance_m)
    return `${t.name} is ${t.height_m} m tall — above your ${input.clearance_m} m clearance`;
  if (t.needs_400v && !input.has_400v && !p.generatorsAllowed)
    return `${t.name} needs 400V power, and generators aren't permitted${input.town ? ` in ${input.town}` : ""}`;
  const doc = ctx.compliance.find((c) => c.truck_id === t.id && c.expires_on && docExpiredOn(c, input.event_date));
  if (doc) return `${t.name}: ${doc.label} expired on ${formatDateDE(doc.expires_on)}`;
  return null;
}

function comboViolations(combo: Truck[], p: Prepared): string[] {
  const ids = new Set(combo.map((t) => t.id));
  const byId = new Map(p.ctx.trucks.map((x) => [x.id, x]));
  const out: string[] = [];
  for (const r of activeRules(p.ctx)) {
    if (!["never_same_event", "never_same_day", "max_one_of_group_on_weekend_day"].includes(r.rule_type)) continue;
    const inCombo = r.truck_ids.filter((id) => ids.has(id));
    if (inCombo.length < 2) continue;
    if (inCombo.length === 2 && allowedTogether(p.ctx, inCombo[0], inCombo[1])) continue;
    if (r.rule_type === "max_one_of_group_on_weekend_day" && !isWeekend(p.input.event_date)) continue;
    out.push(`${inCombo.map((id) => byId.get(id)?.name).join(" + ")} can't work together (${r.description})`);
  }
  if (p.ctx.crews && crewClash([...ids], p.input.event_date, p.ctx.crews)) out.push("two trucks share one crew");
  return out;
}

function dietOk(combo: Truck[], input: EventInput, veganThreshold: number) {
  const veganNeeded = input.guests > 0 && (input.vegan / input.guests) * 100 > veganThreshold;
  return {
    vegan: !veganNeeded || combo.some((t) => t.vegan),
    gf: input.gluten_free === 0 || combo.some((t) => t.gluten_free),
    halal: input.halal === 0 || combo.some((t) => t.halal),
  };
}

export const eventDays = (i: EventInput) => (durationMinutes(i.start_time, i.end_time) + (Number(i.start_time.slice(0, 2)) * 60 + Number(i.start_time.slice(3, 5))) > 1440 ? 2 : 1);

export function prepare(input: EventInput, ctx: EngineContext): Prepared {
  const town = findTown(ctx.towns, input.town);
  const isPublic = input.venue_type === "public_ground";
  const generatorsAllowed = town ? town.generators_allowed : true;
  const espressoTruck = input.espresso ? ctx.trucks.find((t) => t.is_addon && t.status === "active") ?? null : null;
  const p: Prepared = { input, ctx, town, generatorsAllowed, maxVehicles: 99, espresso: null };
  if (espressoTruck && !staticExclusion(espressoTruck, p)) p.espresso = espressoTruck;
  const townMax = isPublic && town ? town.max_trucks : 99;
  p.maxVehicles = Math.max(0, townMax - (p.espresso ? 1 : 0));
  return p;
}

interface CandidateSet {
  cands: Candidate[];
  excluded: { name: string; reason: string }[];
  failures: Issue[];
  foodCandidates: Truck[];
}

export function candidatesFor(input: EventInput, ctx: EngineContext, p = prepare(input, ctx)): CandidateSet {
  const excluded: CandidateSet["excluded"] = [];
  const foodCandidates: Truck[] = [];
  for (const t of ctx.trucks.filter((t) => !t.is_addon)) {
    const r = staticExclusion(t, p);
    if (r) {
      if (t.status !== "retired") excluded.push({ name: t.name, reason: r });
    } else foodCandidates.push(t);
  }
  foodCandidates.sort((a, b) => a.name.localeCompare(b.name));
  const cfg = ctx.config;
  const long = durationMinutes(input.start_time, input.end_time) / 60 > cfg.crew_max_hours;
  const isPublic = input.venue_type === "public_ground";
  const days = eventDays(input);
  const reserved = p.espresso ? Number(p.espresso.footprint_m2) : 0;

  type Ev = { combo: Truck[]; cap: number; fp: number; valid: boolean; structural: boolean };
  const evals: Ev[] = [];
  const n = foodCandidates.length;
  for (let mask = 1; mask < 1 << n; mask++) {
    const combo = foodCandidates.filter((_, i) => mask & (1 << i));
    if (combo.length > p.maxVehicles) continue;
    const cap = combo.reduce((s, t) => s + t.max_guests, 0);
    const fp = combo.reduce((s, t) => s + Number(t.footprint_m2), 0);
    const d = dietOk(combo, input, cfg.vegan_threshold_pct);
    const structural = d.vegan && d.gf && d.halal && fp + reserved <= input.space_m2 && comboViolations(combo, p).length === 0;
    evals.push({ combo, cap, fp, structural, valid: structural && cap >= input.guests });
  }
  const valid = evals.filter((e) => e.valid);
  const cands: Candidate[] = valid.map((e) => {
    const all = [...e.combo, ...(p.espresso ? [p.espresso] : [])];
    const gens = e.combo.filter((t) => t.needs_400v && !input.has_400v).length;
    const pf = isPublic && p.town ? permitFee(p.town, all.map((t) => Number(t.footprint_m2)), days, input.street_group).fee ?? 0 : 0;
    return {
      ids: all.map((t) => t.id),
      vehicles: all.length,
      gens: gens * cfg.generator_fee,
      permit: pf,
      relief: long ? all.length : 0,
      reliefByYard: long && usesYards(ctx) ? all.reduce((m, t) => { const y = yardOf(ctx, t.id, input.event_date)?.id ?? "none"; m[y] = (m[y] ?? 0) + 1; return m; }, {} as Record<string, number>) : undefined,
      km: all.reduce((s2, t) => s2 + (truckKm(ctx, input, t) ?? 0), 0),
      usage: all.reduce((s, t) => s + (ctx.usage?.[t.id] ?? 0), 0),
    };
  });
  cands.sort((a, b) => a.vehicles - b.vehicles || (a.km ?? 0) - (b.km ?? 0) || a.gens - b.gens || a.permit - b.permit || a.ids.join().localeCompare(b.ids.join()));

  const failures: Issue[] = [];
  if (!cands.length) {
    const date = `${weekdayName(input.event_date)} ${formatDateDE(input.event_date)}`;
    const topCap = [...foodCandidates].sort((a, b) => b.max_guests - a.max_guests).slice(0, p.maxVehicles).reduce((s, t) => s + t.max_guests, 0);
    const d = dietOk(foodCandidates, input, cfg.vegan_threshold_pct);
    if (!d.vegan) failures.push({ code: "diet_vegan", message: `More than ${cfg.vegan_threshold_pct}% of your guests are vegan, but no vegan truck is available on ${date}.` });
    if (!d.gf) failures.push({ code: "diet_gf", message: `You have gluten-free guests, but no gluten-free truck is available on ${date}.` });
    if (!d.halal) failures.push({ code: "diet_halal", message: `You have halal guests, but no halal truck is available on ${date}.` });
    if (topCap < input.guests)
      failures.push({ code: "capacity", message: `Only ${Math.min(foodCandidates.length, p.maxVehicles)} truck(s) can come on ${date}, covering up to ${topCap} guests — you asked for ${input.guests}.` });
    if (!failures.length) {
      const minFp = Math.min(...evals.filter((e) => e.cap >= input.guests).map((e) => e.fp + reserved));
      if (isFinite(minFp) && minFp > input.space_m2)
        failures.push({ code: "space", message: `The trucks needed for ${input.guests} guests need at least ${minFp} m², but your venue has ${input.space_m2} m².`, hint: "Try finding a larger space." });
      else failures.push({ code: "pairing", message: `No combination of available trucks satisfies our pairing and crew rules for ${input.guests} guests on ${date}.` });
    }
    if (usesYards(ctx) && excluded.some((e) => /km from our|yard opens/.test(e.reason))) {
      const reach = foodCandidates.map((t) => t.name);
      const cap = foodCandidates.reduce((s2, t) => s2 + t.max_guests, 0);
      const prefix = `${yardDistanceSummary(ctx, input)} ${reach.length ? `Only ${reach.length > 1 ? reach.slice(0, -1).join(", ") + " and " + reach[reach.length - 1] : reach[0]} can reach you (max ${cap} guests)` : "None of our trucks can reach you"}`;
      for (const f of failures) f.message = `${prefix} — ${f.message.charAt(0).toLowerCase()}${f.message.slice(1)}`;
    }
    const best = evals.filter((e) => e.structural).reduce((m, e) => Math.max(m, e.cap), 0);
    if (best > 0 && best < input.guests) failures[failures.length - 1].hint = `Try reducing guests to ${best}.`;
  }
  return { cands: cands.slice(0, 80), excluded, failures, foodCandidates };
}
