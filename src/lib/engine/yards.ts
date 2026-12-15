// Yards: every truck leaves from its own yard (assignment valid on the event date).
import type { EngineContext, EventInput, Truck, Yard } from "./types";

export const usesYards = (ctx: EngineContext) => !!ctx.yards?.length;

export function yardOf(ctx: EngineContext, truckId: string, date: string): Yard | null {
  if (!ctx.yards?.length) return null;
  const a = (ctx.truckYards ?? [])
    .filter((x) => x.truck_id === truckId && x.valid_from <= date && (!x.valid_to || x.valid_to >= date))
    .sort((x, y) => y.valid_from.localeCompare(x.valid_from))[0];
  return a ? ctx.yards.find((y) => y.id === a.yard_id) ?? null : null;
}

export const yardOpenOn = (y: Yard, date: string) => y.status !== "closed" && (!y.active_from || y.active_from <= date);

/** Road km for this truck from its own yard (legacy: single depot distance). */
export function truckKm(ctx: EngineContext, input: EventInput, t: Truck): number | null {
  if (!usesYards(ctx)) return input.distance_km;
  const y = yardOf(ctx, t.id, input.event_date);
  if (!y) return null;
  const v = input.yard_km?.[y.id];
  return v == null ? null : Number(v);
}

/** "Your venue is 52.4 km from our Stuttgart yard and 12.1 km from our Heilbronn yard." */
export function yardDistanceSummary(ctx: EngineContext, input: EventInput): string {
  const parts = (ctx.yards ?? [])
    .filter((y) => y.status !== "closed")
    .map((y) => {
      const km = input.yard_km?.[y.id];
      return km == null ? `an unknown distance from our ${y.name}` : `${Number(km).toFixed(1)} km from our ${y.name}`;
    });
  if (!parts.length) return "";
  return `Your venue is ${parts.length > 1 ? parts.slice(0, -1).join(", ") + " and " + parts[parts.length - 1] : parts[0]} by road.`;
}
