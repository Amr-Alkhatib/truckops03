// Quote phase 2: pick the trucks with the day solver (moving other bookings if needed),
// and when nothing fits, explain which constraint blocks it and what would fit instead.
import type { EngineContext, EventInput, Reshuffle } from "./types";
import { weekdayName } from "./time";
import { solveDay, type SolverBooking, type SolverOptions } from "./solver";
import { candidatesFor, type Prepared } from "./candidates";
import { dayRules, occupancyExclusions, othersOn, toSolver } from "./day";
import type { EventFacts, QuoteOut } from "./quote-checks";
import type { QuoteOptions } from "./quote";

export interface Assignment {
  chosenIds: string[];
  excluded: { name: string; reason: string }[];
  reshuffles: Reshuffle[];
  alternatives: string[][];
}

export function assignTrucks(input: EventInput, ctx: EngineContext, p: Prepared, opts: QuoteOptions, f: EventFacts, out: QuoteOut): Assignment {
  const { blockers, warnings, suggestions } = out;
  const { weekend, durationHours, dateDE, needsSecondCrew } = f;
  const cfg = ctx.config;
  const cs = candidatesFor(input, ctx, p);
  const others = othersOn(ctx, input.event_date, input.booking_id);
  const excluded = [...cs.excluded];
  let chosenIds: string[] = [];
  const reshuffles: Reshuffle[] = [];
  const alternatives: string[][] = [];

  if (opts.forceTruckIds) {
    chosenIds = opts.forceTruckIds;
  } else if (!cs.cands.length) {
    blockers.push(...cs.failures);
  } else {
    const { flex, fixedIds } = toSolver(others, ctx);
    const day = dayRules(ctx, input.event_date, fixedIds);
    const me: SolverBooking = { id: "__new", cands: cs.cands, current: null, locked: false, isNew: true };
    const key = (ids: string[]) => [...ids].sort().join(",");
    const pref = opts.preferTruckIds?.length ? cs.cands.find((c) => key(c.ids) === key(opts.preferTruckIds!)) : undefined;
    let res = pref ? solveDay([{ ...me, cands: [pref] }, ...flex], day) : solveDay([me, ...flex], day);
    if (pref && !res.ok) {
      warnings.push({ code: "choice_unavailable", message: "The trucks you picked are no longer available together on this date — we proposed the best other option." });
      res = solveDay([me, ...flex], day);
    }
    if (res.ok && !opts.noSuggest) {
      const best = res.choice["__new"];
      for (const c of cs.cands) {
        if (alternatives.length >= 4) break;
        if (key(c.ids) === key(best.ids) || c.vehicles !== best.vehicles) continue;
        if (solveDay([{ ...me, cands: [c] }, ...flex], day).ok) alternatives.push(c.ids);
      }
    }
    for (const o of occupancyExclusions(ctx, input.event_date, others)) if (!excluded.some((e) => e.name === o.name)) excluded.push(o);
    if (res.ok) {
      chosenIds = res.choice["__new"].ids;
      for (const id of res.changed) {
        const prev = flex.find((f) => f.id === id)!;
        reshuffles.push({ bookingId: id, from: prev.current ?? [], to: res.choice[id].ids });
      }
    } else {
      // Find the blocking constraint family by relaxing each in turn
      const probe = (o: SolverOptions) => solveDay([me, ...flex], day, o).ok;
      const lockDays = cfg.lock_days ?? 7;
      if (probe({ relaxRelief: true }))
      {
        if (day.reliefCapByYard) {
          const yardIds = new Set(cs.cands.flatMap((c) => Object.keys(c.reliefByYard ?? {})));
          const names = [...yardIds].map((id) => ctx.yards!.find((y) => y.id === id)?.name).filter(Boolean) as string[];
          const none = names.filter((n) => (ctx.yards!.find((y) => y.name === n)?.relief_crews ?? 0) === 0);
          blockers.push({
            code: "relief_crews",
            message: none.length
              ? `No second crew available at the ${none.join(" or ")} for a ${durationHours.toFixed(1).replace(/\.0$/, "")} h event — shorten to ${cfg.crew_max_hours} h or our team will arrange cover.`
              : `All second crews at the ${names.join(" and ")} are already booked on ${dateDE} for long events (> ${cfg.crew_max_hours} h) — shorten to ${cfg.crew_max_hours} h or our team will arrange cover.`,
            hint: `Shorten the event to ≤ ${cfg.crew_max_hours} h.`,
          });
        } else blockers.push({ code: "relief_crews", message: `All ${day.reliefCap} relief crews for long events (> ${cfg.crew_max_hours} h) are already booked on ${dateDE}.`, hint: `Shorten the event to ≤ ${cfg.crew_max_hours} h.` });
      }
      else if (probe({ relaxCrews: true }))
        blockers.push({ code: "crew_conflict", message: `The crews for the trucks your event needs are already working other events on ${dateDE} (Taco Loco and Salsa Sister share one crew${weekend ? "; on weekends Dough Bros borrows it too" : ""}).` });
      else if (probe({ relaxLocks: true }))
        blockers.push({ code: "locked", message: `The trucks you need are committed to events in the next ${lockDays} days (or with issued permits) and can't be moved.` });
      else blockers.push({ code: "fully_booked", message: `All suitable trucks are already booked on ${weekdayName(input.event_date)} ${dateDE}.` });

      // Max guests feasible on this date
      let lo = 0, hi = input.guests - 1;
      while (lo < hi) {
        const mid = Math.ceil((lo + hi) / 2);
        const ci = { ...input, guests: mid, vegan: Math.min(input.vegan, mid), gluten_free: Math.min(input.gluten_free, mid), halal: Math.min(input.halal, mid) };
        const cc = candidatesFor(ci, ctx).cands;
        if (cc.length && solveDay([{ ...me, cands: cc }, ...flex], day).ok) lo = mid;
        else hi = mid - 1;
      }
      if (lo > 0) suggestions.push(`Up to ${lo} guests can be served on ${dateDE}.`);
      if (needsSecondCrew) {
        const end = minutesToTime((Number(input.start_time.slice(0, 2)) * 60 + Number(input.start_time.slice(3, 5)) + cfg.crew_max_hours * 60) % 1440);
        const sc = candidatesFor({ ...input, end_time: end }, ctx).cands;
        if (sc.length && solveDay([{ ...me, cands: sc }, ...flex], day).ok) suggestions.push(`Shorten to ≤ ${cfg.crew_max_hours} h (end at ${end}) and it fits.`);
      }
    }
  }

  return { chosenIds, excluded, reshuffles, alternatives };
}

function minutesToTime(m: number) {
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
}
