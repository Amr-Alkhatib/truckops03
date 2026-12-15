import { Link } from "@tanstack/react-router";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Field } from "@/components/Field";
import { useI18n } from "@/lib/i18n";
import { eur, type Quote } from "@/lib/engine";
import type { Config, Form, SetField } from "./form";

// Step 6: company, PO and contact, plus a second approver above the threshold.
export function CompanyStep({ f, set, errors, cfg, quote }: { f: Form; set: SetField; errors: Record<string, string>; cfg: Config | undefined; quote: Quote | null }) {
  const { t } = useI18n();
  return (
    <>
      <Field label="Company name" error={errors.company_name}><Input value={f.company_name} onChange={(e) => set("company_name", e.target.value)} /></Field>
      <Field label="Billing address" error={errors.billing_address}><Textarea value={f.billing_address} onChange={(e) => set("billing_address", e.target.value)} /></Field>
      <Field label="PO number" error={errors.po_number} hint="Mandatory — no PO, no booking."><Input value={f.po_number} onChange={(e) => set("po_number", e.target.value)} /></Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Contact person" error={errors.contact_name}><Input value={f.contact_name} onChange={(e) => set("contact_name", e.target.value)} /></Field>
        <Field label="Contact mobile" error={errors.contact_mobile}><Input type="tel" value={f.contact_mobile} onChange={(e) => set("contact_mobile", e.target.value)} placeholder="+49 170 1234567" /></Field>
      </div>
      <p className="text-xs text-muted-foreground">
        {t("We use these details only to quote, plan and carry out this booking.")}{" "}
        <Link to="/privacy" className="text-primary hover:underline">{t("See the privacy policy.")}</Link>
      </p>
      {quote?.needsApproval && cfg && (
        <div className="space-y-4 rounded-2xl border border-primary/30 bg-primary/5 p-4">
          <p className="text-sm">{t("This order is above {amount} ({basis}), so a second person at your company must approve it.", { amount: eur(cfg.approval_threshold), basis: t(cfg.approval_basis) })}</p>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Approver name" error={errors.approver_name}><Input value={f.approver_name} onChange={(e) => set("approver_name", e.target.value)} /></Field>
            <Field label="Approver email" error={errors.approver_email}><Input type="email" value={f.approver_email} onChange={(e) => set("approver_email", e.target.value)} /></Field>
          </div>
        </div>
      )}
    </>
  );
}
