import { Field, YesNo } from "@/components/Field";
import { useI18n } from "@/lib/i18n";
import { eur } from "@/lib/engine";
import type { Config, Form, SetField } from "./form";

// Step 5: Espresso Express, public sales and alcohol.
export function AddOnsStep({ f, set, cfg }: { f: Form; set: SetField; cfg: Config | undefined }) {
  const { t } = useI18n();
  return (
    <>
    <button type="button" onClick={() => set("espresso", !f.espresso)} className={`w-full rounded-2xl border p-6 text-left transition-all ${f.espresso ? "border-primary shadow-elegant" : "hover:border-primary/50"}`}>
      <div className="flex items-center justify-between">
        <h3 className="text-xl font-semibold">☕ Espresso Express</h3>
        <span className="font-semibold">{cfg ? eur(cfg.espresso_price) : "…"} {t("net")}</span>
      </div>
      <p className="mt-1 text-sm text-muted-foreground">{t("Barista coffee bar, flat fee. Only together with at least one food truck.")} {f.espresso ? t("✓ Added") : t("Tap to add")}</p>
    </button>
    <Field label="Selling to the public without prior order?" hint="Normally no — corporate catering is pre-ordered. If yes, a Reisegewerbekarte (§55 GewO) is needed and Sundays/holidays are not possible.">
      <YesNo value={f.sales_to_public} onChange={(v) => set("sales_to_public", v)} />
    </Field>
    <Field label="Will alcohol be served?" hint="If yes, the town must issue a Gestattung (§12 GastG) — the booking goes to Permit check.">
      <YesNo value={f.alcohol_served} onChange={(v) => set("alcohol_served", v)} />
    </Field>
    </>
  );
}
