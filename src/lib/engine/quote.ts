// Quote builder: runs the three phases and assembles the Quote.
import type { EngineContext, EventInput, Quote, Truck } from "./types";
import { addDays, formatDateDE, weekdayName } from "./time";
import { activeRules, prepare } from "./candidates";
import { checkEvent, type QuoteOut } from "./quote-checks";
import { assignTrucks } from "./quote-assignment";
import { priceLines } from "./quote-lines";

export interface QuoteOptions {
  /** use exactly these truck ids (re-pricing an existing booking) */
  forceTruckIds?: string[];
  /** planner's choice among valid options; ignored if not valid on that day */
  preferTruckIds?: string[];
  noSuggest?: boolean;
}

export function buildQuote(input: EventInput, ctx: EngineContext, opts: QuoteOptions = {}): Quote {
  const cfg = ctx.config;
  const out: QuoteOut = { blockers: [], warnings: [], notes: [], permitReasons: [], suggestions: [] };
  const { blockers, warnings, notes, permitReasons, suggestions } = out;
  const p = prepare(input, ctx);
  const facts = checkEvent(input, ctx, p, out);
  const { weekend, durationHours, isPublic, dateDE, townUnknown } = facts;
  const { chosenIds, reshuffles, alternatives, ...assigned } = assignTrucks(input, ctx, p, opts, facts, out);
  let excluded = assigned.excluded;

  const bertha = excluded.find((e) => e.reason.includes("400V"));
  if (bertha && blockers.length) suggestions.push(`A private campus or 400 V power would allow ${bertha.name}.`);
  if (blockers.length && !opts.noSuggest && !opts.forceTruckIds) {
    const found: string[] = [];
    for (let k = 1; k <= 14 && found.length < 3; k++) {
      for (const d of [addDays(input.event_date, -k), addDays(input.event_date, k)]) {
        if (d < ctx.today || found.length >= 3) continue;
        if (buildQuote({ ...input, event_date: d }, ctx, { noSuggest: true }).ok) found.push(d);
      }
    }
    if (found.length) suggestions.unshift(`Nearest dates that work: ${found.sort().map((d) => `${weekdayName(d).slice(0, 3)} ${formatDateDE(d)}`).join(", ")}.`);
  }

  const byId = new Map(ctx.trucks.map((t) => [t.id, t]));
  const chosen = chosenIds.map((id) => byId.get(id)).filter(Boolean) as Truck[];
  const trucks = chosen.filter((t) => !t.is_addon);
  const espresso = chosen.find((t) => t.is_addon) ?? null;
  const vehicles = trucks.length + (espresso ? 1 : 0);
  {
    const maxCap = Math.max(...ctx.trucks.filter((t) => !t.is_addon).map((t) => t.max_guests), 1);
    const byGuests = Math.ceil(input.guests / maxCap);
    if (trucks.length > byGuests) {
      const why = [input.vegan / Math.max(input.guests, 1) * 100 > cfg.vegan_threshold_pct && "vegan", input.gluten_free > 0 && "gluten-free", input.halal > 0 && "halal"].filter(Boolean).join(", ");
      notes.push(`${trucks.length - byGuests} extra truck(s) added: ${byGuests} would cover ${input.guests} guests, but no smaller combination serves all your ${why || "dietary"} guests.`);
    }
  }
  if (!opts.forceTruckIds && chosenIds.length) excluded = excluded.filter((e) => !chosen.some((t) => t.name === e.name));

  // Route clearance (HGV height) for trucks with a min_clearance_route rule
  const routeCheckTruckIds = chosen
    .filter((t) => activeRules(ctx).some((r) => r.rule_type === "min_clearance_route" && r.truck_ids.includes(t.id)))
    .map((t) => t.id);

  // Onboarding trucks: may be quoted, but staff must finish their documents before confirming
  if (ctx.onboardingOpen?.length)
    for (const t of chosen) {
      const open = ctx.onboardingOpen.filter((o) => o.truck_id === t.id).map((o) => o.label.replace(` — ${t.name}`, ""));
      if (open.length) permitReasons.push(`${t.name} is still onboarding (${open.join(", ")}) — our team completes these before confirming.`);
    }

  const { lines, vatGroups, totalNet, totalVat, totalGross, travel, zoneFee } = priceLines(input, ctx, p, facts, { chosen, trucks, espresso, vehicles });
  const basis = cfg.approval_basis === "gross" ? totalGross : totalNet;
  if (reshuffles.length) notes.push(`To make room, ${reshuffles.length} other booking(s) on ${dateDE} will be re-assigned to different trucks.`);
  if (permitReasons.length) notes.push("Permit check: our team confirms the permit before the booking is confirmed.");

  return {
    ok: blockers.length === 0,
    blockers,
    warnings,
    notes,
    lines,
    vat: vatGroups,
    totalNet,
    totalVat,
    totalGross,
    trucks: trucks.map(({ id, name, cuisine, vegan, vegetarian }) => ({ id, name, cuisine, vegan, vegetarian: !!(vegetarian || vegan) })),
    espressoTruckId: espresso?.id ?? null,
    durationHours,
    isWeekend: weekend,
    zoneFee,
    travel,
    permitRequired: isPublic,
    needsApproval: basis > cfg.approval_threshold,
    needsReview: false,
    excluded,
    permitCheck: permitReasons.length > 0,
    alternatives,
    permitReasons,
    townUnknown,
    routeCheckTruckIds,
    reshuffles,
    suggestions: [...new Set(suggestions)],
  };
}
