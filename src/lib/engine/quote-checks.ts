// Quote phase 1: checks that depend on the event alone (date, distance, VAT, permits,
// quiet hours, holidays, Reisegewerbe, crew hours, company compliance, espresso).
import type { EngineContext, EventInput, Issue, VatCategory } from "./types";
import { addDays, daysBetween, durationMinutes, formatDateDE, isSunday, isWeekend, runsPastQuietHours, silentDaysBW } from "./time";
import { docExpiredOn, townFeeValue, townLeadWeeks, townVerified, vatRateFor, zoneFeeFor } from "./pricing";
import { usesYards, yardDistanceSummary } from "./yards";
import { staticExclusion, type Prepared } from "./candidates";

/** What the quote phases collect, in the order they were found. */
export interface QuoteOut {
  blockers: Issue[];
  warnings: Issue[];
  notes: string[];
  permitReasons: string[];
  suggestions: string[];
}

/** Facts about the event that the later phases reuse. */
export interface EventFacts {
  weekend: boolean;
  durationHours: number;
  isPublic: boolean;
  dateDE: string;
  needsSecondCrew: boolean;
  vat: Record<VatCategory, number>;
  legacyZone: number | null;
  townUnknown: boolean;
}

export function checkEvent(input: EventInput, ctx: EngineContext, p: Prepared, out: QuoteOut): EventFacts {
  const { blockers, warnings, notes, permitReasons } = out;
  const cfg = ctx.config;
  const weekend = isWeekend(input.event_date);
  const durationHours = durationMinutes(input.start_time, input.end_time) / 60;
  const town = p.town;
  const isPublic = input.venue_type === "public_ground";
  const dateDE = formatDateDE(input.event_date);
  const year = Number(input.event_date.slice(0, 4));
  const holiday = ctx.holidays?.find((h) => h.date === input.event_date);
  const silent = silentDaysBW(year).find((d) => d.date === input.event_date);

  if (input.vegan > input.guests || input.gluten_free > input.guests || input.halal > input.guests)
    blockers.push({ code: "diet_counts", message: "Dietary counts can't be higher than the total number of guests." });
  if (input.event_date < ctx.today) blockers.push({ code: "past_date", message: "The event date is in the past." });

  // Distance
  const legacyZone = zoneFeeFor(input.distance_km, cfg.travel_zones);
  if (!usesYards(ctx)) {
    if (input.distance_km > cfg.max_distance_km || legacyZone == null)
      blockers.push({ code: "distance", message: `We don't travel further than ${cfg.max_distance_km} km from our ${cfg.depot?.label ?? "depot"} — your venue is ${input.distance_km.toFixed(1)} km by road.` });
  } else {
    const kms = Object.values(input.yard_km ?? {}).filter((v): v is number => v != null).map(Number);
    if (kms.length && Math.min(...kms) > cfg.max_distance_km)
      blockers.push({ code: "distance", message: `We don't travel further than ${cfg.max_distance_km} km from our yards. ${yardDistanceSummary(ctx, input)}` });
  }

  // VAT by date of service
  const vat: Record<VatCategory, number> = { food: 0, beverage: 0, services: 0, permit: 0 };
  for (const c of ["food", "beverage", "services", "permit"] as VatCategory[]) {
    const r = vatRateFor(ctx, c, input.event_date);
    if (r == null) blockers.push({ code: "vat_missing", message: `No VAT rate for ${c} is configured for ${dateDE}. Our team needs to enter it first.` });
    vat[c] = r ?? 0;
  }

  // Permits / town registry
  let townUnknown = false;
  if (isPublic) {
    if (!town) {
      townUnknown = true;
      permitReasons.push(`${input.town || "This town"} isn't in our permit registry yet — our team will check the Sondernutzungserlaubnis.`);
    } else {
      const lead = townLeadWeeks(town);
      if (lead != null && lead > 0) {
        const daysAhead = daysBetween(ctx.today, input.event_date);
        if (daysAhead < lead * 7)
          blockers.push({ code: "lead_time", message: `${town.name} needs ${lead} weeks to issue the ${town.permit_name}. ${dateDE} is only ${daysAhead} days away.`, hint: `Pick a date on or after ${formatDateDE(addDays(ctx.today, lead * 7))}.` });
      } else if (lead == null) permitReasons.push(`${town.name} doesn't publish a lead time for the ${town.permit_name}.`);
      if (!townVerified(town)) permitReasons.push(`${town.name}: permit details are not fully verified yet.`);
      if (town.fee_model === "unknown" || (town.fee_model !== "per_started_3m2_per_day" && townFeeValue(town) == null))
        permitReasons.push(`${town.name}: permit fee not published — to be confirmed.`);
      notes.push(`Public ground: ${town.permit_name} from ${town.authority_name || town.issuing_authority} — fee passed through at cost.`);
    }
  } else {
    notes.push("Private company campus: no Sondernutzungserlaubnis needed — written landowner consent required.");
  }
  if (input.alcohol_served) permitReasons.push(`Alcohol served: a Gestattung (§12 GastG) from ${input.town || "the town"} is required.`);

  // Quiet hours (legacy per-town) and TA Lärm night time
  if (town?.quiet_hours_start && runsPastQuietHours(input.start_time, input.end_time, town.quiet_hours_start)) {
    const msg = `Your event runs past ${town.name}'s quiet hours (from ${town.quiet_hours_start.slice(0, 5)}).`;
    if (isPublic && town.quiet_hours_mode === "block") permitReasons.push(`${msg} Staff must check with ${town.name} whether a late finish is allowed.`);
    else warnings.push({ code: "quiet_hours", message: `${msg} Please keep noise low after that time.` });
  }
  const night = town?.night_warn_from ?? "22:00";
  if (isPublic && runsPastQuietHours(input.start_time, input.end_time, night)) {
    permitReasons.push(`Ends after ${night.slice(0, 5)} on public ground (TA Lärm night time) — staff must confirm the late finish with ${town?.name ?? "the town"}.`);
    warnings.push({ code: "ta_laerm", message: `Your event runs past ${night.slice(0, 5)} — TA Lärm night time (22:00–06:00). Near residences, generators and music must be kept quiet.` });
  }

  // Holidays
  if (holiday) warnings.push({ code: "holiday", message: `${dateDE} is a public holiday in Baden-Württemberg (${holiday.name}).` });
  if (silent) warnings.push({ code: "silent_day", message: `${dateDE} is a "stiller Feiertag" (${silent.name}, Feiertagsgesetz BW) — public entertainment is restricted.` });
  if (isSunday(input.event_date) || holiday)
    notes.push("Sunday/holiday work: each crew member gets a replacement rest day within 2 weeks and ≥ 15 free Sundays per year (§§10–11 ArbZG).");

  // Selling to the public without prior order → Reisegewerbe
  if (input.sales_to_public) {
    if (isSunday(input.event_date) || holiday)
      blockers.push({ code: "reisegewerbe_sunday", message: `Selling to the public without prior order (Reisegewerbe) isn't allowed on Sundays or public holidays (§55a GewO).`, hint: "Pick a weekday or Saturday, or book it as pre-ordered corporate catering." });
    const card = ctx.compliance.find((c) => c.doc_type === "reisegewerbekarte");
    if (!card || !card.expires_on || docExpiredOn(card, input.event_date))
      blockers.push({ code: "reisegewerbe_card", message: `Selling to the public needs a valid Reisegewerbekarte (§55 GewO) on ${dateDE}${card?.expires_on ? ` — ours expires on ${formatDateDE(card.expires_on)}` : " — none is on file"}.` });
  }

  // Crew hours
  const needsSecondCrew = durationHours > cfg.crew_max_hours;
  if (needsSecondCrew && !cfg.second_crew_enabled)
    blockers.push({ code: "crew_hours", message: `Our crews work max ${cfg.crew_max_hours} h per event (ArbZG §4: break after 6 h); yours is ${durationHours.toFixed(1)} h and we can't add a second shift right now.`, hint: `Shorten the event to ${cfg.crew_max_hours} hours.` });

  // Company compliance (required, company-level, not person-specific)
  for (const c of ctx.compliance.filter((c) => !c.truck_id && !c.crew_member && c.doc_type !== "reisegewerbekarte" && docExpiredOn(c, input.event_date) && (c as any).required !== false))
    blockers.push({ code: "compliance", message: `We can't take bookings on ${dateDE}: our ${c.label} expires on ${formatDateDE(c.expires_on)}. Our team is renewing it.` });
  for (const c of ctx.compliance.filter((c) => c.crew_member && docExpiredOn(c, input.event_date)))
    warnings.push({ code: "crew_doc", message: `${c.crew_member}: ${c.label} expired — they can't be scheduled on ${dateDE}.` });

  // Espresso
  if (input.espresso) {
    const espressoTruck = ctx.trucks.find((t) => t.is_addon && t.status === "active");
    if (!espressoTruck) blockers.push({ code: "espresso", message: "Espresso Express is not available." });
    else if (!p.espresso) blockers.push({ code: "espresso", message: staticExclusion(espressoTruck, { ...p, espresso: null }) ?? "Espresso Express can't come.", hint: "Remove the Espresso Express add-on or choose another date." });
  }

  return { weekend, durationHours, isPublic, dateDE, needsSecondCrew, vat, legacyZone, townUnknown };
}
