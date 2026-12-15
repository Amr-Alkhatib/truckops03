import { Link } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { motion } from "framer-motion";
import { useState } from "react";
import { toast } from "sonner";
import { Bookmark, Check, Copy } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field } from "@/components/Field";
import type { SubmitResult } from "@/lib/booking.functions";
import { useI18n } from "@/lib/i18n";
import { eur } from "@/lib/engine";
import { toPayload, type Form, type PlannerLink } from "./form";

// Shown after a booking went through: reference, approval link, and "Save this place".
export function SuccessView({ result, form, link: plannerLink }: { result: Extract<SubmitResult, { ok: true }>; form: Form; link?: PlannerLink }) {
  const { t } = useI18n();
  const [saveOpen, setSaveOpen] = useState(false);
  const [label, setLabel] = useState("");
  const qc = useQueryClient();
  const link = result.approvalToken ? `${typeof window !== "undefined" ? window.location.origin : ""}/approve/${result.approvalToken}` : null;

  const savePreset = async () => {
    if (!label.trim()) return toast.error(t("Give your place a name"));
    const { data: u } = await supabase.auth.getUser();
    const p = toPayload(form);
    const { error } = await supabase.from("event_presets").insert({
      user_id: u.user!.id, label: label.trim(), venue_name: form.venue_name, address: form.address, town: form.town, lat: form.lat, lon: form.lon,
      venue_type: form.venue_type as any, has_400v: !!form.has_400v, clearance_m: p.clearance_m ?? null, space_m2: p.space_m2!, start_time: form.start_time,
      end_time: form.end_time, guests: p.guests!, vegan: p.vegan!, gluten_free: p.gluten_free!, halal: p.halal!,
    });
    if (error) return toast.error(error.message);
    toast.success(t("Saved to your places"));
    qc.invalidateQueries({ queryKey: ["presets"] });
    setSaveOpen(false);
  };

  return (
    <main className="mx-auto max-w-2xl px-4 py-16">
      <motion.div initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }} className="glass rounded-3xl p-8 text-center">
        <div className="mx-auto grid size-14 place-items-center rounded-full bg-gradient-primary text-primary-foreground"><Check className="size-7" /></div>
        <h1 className="mt-4 text-3xl font-semibold">{t(result.status === "confirmed" ? "Booking confirmed" : result.status === "permit_check" ? "Booking received — permit check" : "Awaiting client approval")}</h1>
        {result.status === "permit_check" && <p className="mt-2 text-sm text-muted-foreground">{t(result.routeNote ? "Our team confirms the permit and the truck route clearance before the booking is confirmed." : "Our team confirms the permit before the booking is confirmed.")} {result.quote.permitReasons.map((r) => t(r)).join(" ")} {result.routeNote ? t(result.routeNote) : ""}</p>}
        <p className="mt-1 text-muted-foreground">{t("Reference {ref} · {total} gross", { ref: result.ref, total: eur(result.quote.totalGross) })}</p>
        {link && (
          <div className="mt-6 rounded-2xl border p-4 text-left">
            <p className="text-sm">{t("Send this link to {name} ({email}). They can accept or reject without an account.", { name: form.approver_name, email: form.approver_email })}</p>
            <div className="mt-3 flex gap-2">
              <Input readOnly value={link} className="font-mono text-xs" />
              <Button variant="outline" size="icon" onClick={() => { navigator.clipboard.writeText(link); toast.success(t("Link copied")); }}><Copy /></Button>
            </div>
          </div>
        )}
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          {plannerLink ? (
            <Button variant="hero" onClick={() => window.location.reload()}>{t("New booking")}</Button>
          ) : (
            <>
              <Button variant="hero" asChild><Link to="/bookings/$id" params={{ id: result.bookingId }}>{t("View booking")}</Link></Button>
              <Button variant="outline" onClick={() => setSaveOpen(true)}><Bookmark /> {t("Save this place")}</Button>
            </>
          )}
        </div>
      </motion.div>
      <Dialog open={saveOpen} onOpenChange={setSaveOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>{t("Save this place")}</DialogTitle></DialogHeader>
          <Field label="Label"><Input value={label} onChange={(e) => setLabel(e.target.value)} placeholder={t("e.g. HQ summer party")} /></Field>
          <Button variant="hero" onClick={savePreset}>{t("Save place")}</Button>
        </DialogContent>
      </Dialog>
    </main>
  );
}
