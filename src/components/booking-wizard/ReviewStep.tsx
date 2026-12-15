import type { useStaticData } from "@/hooks/use-engine";
import type { SubmitResult } from "@/lib/booking.functions";
import { useI18n } from "@/lib/i18n";
import { formatDateDE, type Quote } from "@/lib/engine";
import type { Form, Pkg, SetField } from "./form";

// Step 7: review, with the other valid truck combinations to swap to.
export function ReviewStep({ f, set, pkgOf, shownQuote, staticQ, result }: { f: Form; set: SetField; pkgOf: (slug: string) => Pkg | undefined; shownQuote: Quote | null; staticQ: ReturnType<typeof useStaticData>; result: SubmitResult | null }) {
  const { t } = useI18n();
  return (
    <div className="space-y-4 text-sm">
      <h2 className="text-2xl font-semibold">{t("Review")}</h2>
      <dl className="grid gap-x-6 gap-y-2 sm:grid-cols-2">
        {[
          ["Package", pkgOf(f.package)?.name ?? t("Custom event")],
          ["Date", `${formatDateDE(f.event_date)}, ${f.start_time}–${f.end_time}`],
          ["Venue", `${f.venue_name}, ${f.address}`],
          ["Venue type", t(f.venue_type === "public_ground" ? "Public ground" : "Private company campus")],
          ["Power / clearance / space", `${f.has_400v ? "400V" : t("No 400V")} · ${f.no_clearance_limit ? t("no height limit") : f.clearance_m + " m"} · ${f.space_m2} m²`],
          ["Guests", t("{n} (vegan {v}, gluten-free {g}, halal {h})", { n: f.guests, v: f.vegan, g: f.gluten_free, h: f.halal })],
          ["Company", `${f.company_name} · PO ${f.po_number}`],
          ["Contact", `${f.contact_name} · ${f.contact_mobile}`],
        ].map(([k, v]) => (
          <div key={k}><dt className="text-xs uppercase tracking-wider text-muted-foreground">{t(k)}</dt><dd className="font-medium">{v}</dd></div>
        ))}
      </dl>
      {shownQuote?.ok && shownQuote.alternatives.length > 0 && (
        <div className="rounded-2xl border p-4">
          <p className="mb-2 font-semibold">{t("Trucks")}</p>
          <p className="mb-3 text-xs text-muted-foreground">{t("We picked the best fit. You can swap to another valid combination:")}</p>
          <div className="flex flex-col gap-2">
            {[shownQuote.trucks.map((x) => x.id).concat(shownQuote.espressoTruckId ? [shownQuote.espressoTruckId] : []), ...shownQuote.alternatives].map((ids, i) => {
              const names = ids.map((id) => staticQ.data?.trucks.find((tr) => tr.id === id)?.name).filter(Boolean).join(" + ");
              return (
                <label key={ids.join()} className="flex cursor-pointer items-center gap-2">
                  <input type="radio" name="trucks" checked={i === 0} onChange={() => set("truck_choice", ids)} />
                  <span className={i === 0 ? "font-medium" : ""}>{names}{i === 0 && ` (${t("selected")})`}</span>
                </label>
              );
            })}
          </div>
        </div>
      )}
      {result && !result.ok && (
        <div className="rounded-xl border border-destructive/30 bg-destructive/10 p-4">
          {t(result.leadCreated ? "We've passed your request to our team — they'll contact you about permits for this town." : result.error ?? "This booking can't be processed — see the issues in the quote panel.")}
        </div>
      )}
    </div>
  );
}
