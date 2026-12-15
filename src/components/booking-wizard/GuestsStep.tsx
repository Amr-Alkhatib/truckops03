import { Input } from "@/components/ui/input";
import { Field } from "@/components/Field";
import { useI18n } from "@/lib/i18n";
import type { Form, SetField } from "./form";

// Step 4: guest numbers per diet.
export function GuestsStep({ f, set, errors }: { f: Form; set: SetField; errors: Record<string, string> }) {
  const { t } = useI18n();
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <Field label="Total guests" error={errors.guests}><Input inputMode="numeric" value={f.guests} onChange={(e) => set("guests", e.target.value)} /></Field>
      <Field label="Vegan guests" error={errors.vegan}><Input inputMode="numeric" value={f.vegan} onChange={(e) => set("vegan", e.target.value)} /></Field>
      <Field label="Gluten-free guests" error={errors.gluten_free}><Input inputMode="numeric" value={f.gluten_free} onChange={(e) => set("gluten_free", e.target.value)} /></Field>
      <Field label="Halal guests" error={errors.halal}><Input inputMode="numeric" value={f.halal} onChange={(e) => set("halal", e.target.value)} /></Field>
      <p className="text-xs text-muted-foreground sm:col-span-2">{t("Enter 0 if none. We'll pick trucks that cover every diet.")}</p>
    </div>
  );
}
