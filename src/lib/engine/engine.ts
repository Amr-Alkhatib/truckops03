// TruckOps pricing & rules engine — pure, deterministic, unit-testable.
// No I/O, no hard-coded prices: everything comes from EngineContext.
//
// This file is the engine's public surface. The code lives in:
//   pricing.ts           money, VAT, the town registry and permit fees
//   yards.ts             which yard a truck leaves from, and how far it drives
//   candidates.ts        which truck combinations can serve one event, and why others can't
//   day.ts               the other bookings on a date, in the form the solver takes
//   quote.ts             buildQuote, which runs three phases:
//     quote-checks.ts      checks on the event itself (date, distance, VAT, permits, noise, crews…)
//     quote-assignment.ts  picks the trucks with the day solver, or explains what blocks it
//     quote-lines.ts       the priced lines, VAT groups and totals
//   plan.ts              re-plans an existing day
//   solver.ts            the day-level truck assignment search
//   time.ts, types.ts    dates and the shared types
export { round2, eur, findTown, zoneFeeFor, vatRateFor, permitFee } from "./pricing";
export { yardOf, yardOpenOn, truckKm, yardDistanceSummary } from "./yards";
export { candidatesFor } from "./candidates";
export { buildQuote, type QuoteOptions } from "./quote";
export { planDay, type DayPlan } from "./plan";
export type { PairRule } from "./types";
