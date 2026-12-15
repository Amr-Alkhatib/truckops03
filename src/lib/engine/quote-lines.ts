// Quote phase 3: the priced lines (all NET), VAT groups and totals.
import type { EngineContext, EventInput, Quote, QuoteLine, Truck, VatCategory, VatGroup } from "./types";
import { eur, permitFee, round2 } from "./pricing";
import { truckKm, usesYards, yardOf } from "./yards";
import { eventDays, type Prepared } from "./candidates";
import type { EventFacts } from "./quote-checks";

export interface Vehicles {
  chosen: Truck[];
  trucks: Truck[];
  espresso: Truck | null;
  vehicles: number;
}

export function priceLines(input: EventInput, ctx: EngineContext, p: Prepared, f: EventFacts, v: Vehicles) {
  const cfg = ctx.config;
  const { vat, legacyZone, needsSecondCrew, durationHours, weekend, isPublic } = f;
  const { chosen, trucks, espresso, vehicles } = v;
  const town = p.town;

  const lines: QuoteLine[] = [];
  const add = (key: QuoteLine["key"], label: string, net: number, category: VatCategory, tbc = false) => {
    if (net > 0 || tbc) lines.push({ key, label, net: round2(net), vatRate: vat[category], category, ...(tbc ? { tbc } : {}) });
  };
  const foodTrucks = Math.max(trucks.length, 1);
  const perGuest = cfg.per_guest_price * input.guests;
  const minSpend = cfg.min_spend_per_truck * foodTrucks;
  add("food", perGuest >= minSpend ? `Catering: ${input.guests} guests × ${eur(cfg.per_guest_price)}` : `Catering minimum spend: ${foodTrucks} truck(s) × ${eur(cfg.min_spend_per_truck)}`, Math.max(perGuest, minSpend), "food");
  if (espresso) add("espresso", "Espresso Express coffee bar (flat)", cfg.espresso_price, "beverage");
  const travel: Quote["travel"] = [];
  if (!usesYards(ctx)) {
    if (legacyZone != null && input.distance_km <= cfg.max_distance_km) add("travel", `Travel zone (${input.distance_km.toFixed(1)} km by road)`, legacyZone, "services");
  } else {
    const sorted = [...cfg.travel_zones].sort((a, b) => a.max_km - b.max_km);
    const vehiclesForTravel = [...trucks, ...(espresso && cfg.charge_addon_travel !== false ? [espresso] : [])];
    for (const t of vehiclesForTravel) {
      const km = truckKm(ctx, input, t);
      if (km == null) continue;
      const zi = sorted.findIndex((z) => km <= z.max_km);
      if (zi < 0) continue;
      const y = yardOf(ctx, t.id, input.event_date);
      travel.push({ truck_id: t.id, truck: t.name, yard: y?.name ?? null, km, fee: sorted[zi].fee });
      add("travel", `Travel – ${t.name} from ${y?.name ?? "yard"}, ${km.toFixed(1)} km, Zone ${zi + 1}`, sorted[zi].fee, "services");
    }
  }
  const zoneFee = usesYards(ctx) ? (travel.length ? travel.reduce((s2, x) => s2 + x.fee, 0) : null) : legacyZone;
  const genTrucks = trucks.filter((t) => t.needs_400v && !input.has_400v);
  if (genTrucks.length) add("generator", `Generator for ${genTrucks.map((t) => t.name).join(", ")} (no 400 V on site)`, genTrucks.length * cfg.generator_fee, "services");
  if (needsSecondCrew && cfg.second_crew_enabled)
    add("crew", `Second crew shift (event ${durationHours.toFixed(1)} h > ${cfg.crew_max_hours} h) × ${vehicles} vehicle(s)`, vehicles * cfg.second_crew_fee_per_truck, "services");
  if (weekend && cfg.weekend_surcharge_pct > 0) {
    for (const l of [...lines]) {
      if (cfg.weekend_applies_to.includes(l.key))
        lines.push({ key: "weekend", label: `Weekend surcharge ${cfg.weekend_surcharge_pct}% on ${l.key}`, net: round2((l.net * cfg.weekend_surcharge_pct) / 100), vatRate: l.vatRate, category: l.category });
    }
  }
  if (isPublic) {
    const permitName = town?.permit_name ?? "Sondernutzungserlaubnis";
    const fps = chosen.map((t) => Number(t.footprint_m2));
    const pf = town && chosen.length ? permitFee(town, fps, eventDays(input), input.street_group) : { fee: null, detail: "town not in registry" };
    if (pf.fee == null) add("permit", `${permitName} ${town?.name ?? input.town} — to be confirmed, passed through at cost (no VAT)`, 0, "permit", true);
    else add("permit", `${permitName} ${town!.name}: ${pf.detail} (passed through at cost, no VAT)`, pf.fee, "permit");
  }

  const groups = new Map<number, VatGroup>();
  for (const l of lines) {
    const g = groups.get(l.vatRate) ?? { rate: l.vatRate, net: 0, vat: 0 };
    g.net = round2(g.net + l.net);
    groups.set(l.vatRate, g);
  }
  const vatGroups = [...groups.values()].map((g) => ({ ...g, vat: round2((g.net * g.rate) / 100) })).sort((a, b) => a.rate - b.rate);
  const totalNet = round2(lines.reduce((s, l) => s + l.net, 0));
  const totalVat = round2(vatGroups.reduce((s, g) => s + g.vat, 0));
  const totalGross = round2(totalNet + totalVat);

  return { lines, vatGroups, totalNet, totalVat, totalGross, travel, zoneFee };
}
