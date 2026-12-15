// Money, VAT, the town registry and permit fees.
import type { ComplianceItem, EngineContext, Town, VatCategory } from "./types";

export const round2 = (n: number) => Math.round(n * 100) / 100;
export const eur = (n: number) => new Intl.NumberFormat("de-DE", { style: "currency", currency: "EUR" }).format(n);

export function findTown(towns: Town[], name: string): Town | undefined {
  const n = name.trim().toLowerCase();
  return towns.find((t) => t.name.trim().toLowerCase() === n);
}

export function zoneFeeFor(km: number, zones: { max_km: number; fee: number }[]): number | null {
  const sorted = [...zones].sort((a, b) => a.max_km - b.max_km);
  const z = sorted.find((z) => km <= z.max_km);
  return z ? z.fee : null;
}

/** VAT rate valid on the date of service (event date). */
export function vatRateFor(ctx: EngineContext, category: VatCategory, date: string): number | null {
  if (!ctx.vatRates) return ctx.config.vat[category];
  const hits = ctx.vatRates
    .filter((r) => r.category === category && r.valid_from <= date && (!r.valid_to || r.valid_to >= date))
    .sort((a, b) => b.valid_from.localeCompare(a.valid_from));
  return hits.length ? Number(hits[0].rate) : null;
}

export const townFeeValue = (t: Town) => (t.fee_value !== undefined ? t.fee_value : t.fee_amount ?? null);
export const townLeadWeeks = (t: Town) => (t.lead_weeks !== undefined ? t.lead_weeks : t.lead_time_weeks ?? null);
export const townVerified = (t: Town) => (t.status ?? "verified") === "verified";

/** Permit fee for one event. null = unknown (to be confirmed). */
export function permitFee(
  town: Town,
  footprints: number[],
  days: number,
  streetGroup?: string | null,
): { fee: number | null; detail: string } {
  const v = townFeeValue(town);
  switch (town.fee_model) {
    case "per_started_3m2_per_day": {
      const group = streetGroup || town.fee_table?.default_group || "S";
      const rate = town.fee_table?.groups?.[group];
      if (rate == null) return { fee: null, detail: "fee table missing" };
      const units = footprints.reduce((s, fp) => s + Math.ceil(fp / 3), 0);
      const est = !streetGroup ? " — max. estimate, final amount per Gebührenbescheid" : "";
      return { fee: units * rate * days, detail: `${units} × started 3 m² × ${eur(rate)} (street group ${group})${days > 1 ? ` × ${days} days` : ""}${est}` };
    }
    case "per_started_m2_per_day": {
      if (v == null) return { fee: null, detail: "rate unknown" };
      const units = footprints.reduce((s, fp) => s + Math.ceil(fp), 0);
      const fee = Math.max(units * v * days, town.min_fee ?? 0);
      const est = (town.fee_table as any)?.estimate === "max" ? " — max. estimate, final per Gebührenbescheid" : "";
      return { fee, detail: `${units} m² × ${eur(v)}${days > 1 ? ` × ${days} days` : ""}${town.min_fee ? `, min. ${eur(town.min_fee)}` : ""}${est}` };
    }
    case "per_truck":
      return v == null ? { fee: null, detail: "rate unknown" } : { fee: v * footprints.length * days, detail: `${footprints.length} vehicle(s) × ${eur(v)}` };
    case "flat":
      return v == null ? { fee: null, detail: "rate unknown" } : { fee: v, detail: "flat fee" };
    case "per_m2":
      return v == null ? { fee: null, detail: "rate unknown" } : { fee: v * footprints.reduce((s, x) => s + x, 0), detail: "per m²" };
    default:
      return { fee: null, detail: "fee schedule not published" };
  }
}

export const docExpiredOn = (c: ComplianceItem, date: string) => (c.expires_on ? c.expires_on < date : c.expired);
