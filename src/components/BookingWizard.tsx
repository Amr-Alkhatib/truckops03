import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AnimatePresence, motion } from "framer-motion";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { Bookmark, Check, ChevronLeft, ChevronRight, Download } from "lucide-react";
import { useServerFn } from "@tanstack/react-start";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { QuoteSummary } from "@/components/QuoteSummary";
import { useDateData, useStaticData, useYardRoutes } from "@/hooks/use-engine";
import { bookingSchema } from "@/lib/booking-schema";
import { previewQuote, previewQuoteByToken, submitBooking, submitBookingByToken, type SubmitResult } from "@/lib/booking.functions";
import { usePackages } from "@/hooks/use-packages";
import { useI18n } from "@/lib/i18n";
import { useAuth } from "@/hooks/use-auth";
import { buildQuote } from "@/lib/engine";
import { makeContext as _m } from "@/lib/data";
import { downloadQuotePdf } from "@/lib/pdf";
import { EMPTY, STEPS, STEP_FIELDS, toPayload, type Form, type PlannerLink, type RouteState } from "./booking-wizard/form";
import { SavedPlaces } from "./booking-wizard/SavedPlaces";
import { PackageStep } from "./booking-wizard/PackageStep";
import { DateStep } from "./booking-wizard/DateStep";
import { VenueStep } from "./booking-wizard/VenueStep";
import { GuestsStep } from "./booking-wizard/GuestsStep";
import { AddOnsStep } from "./booking-wizard/AddOnsStep";
import { CompanyStep } from "./booking-wizard/CompanyStep";
import { ReviewStep } from "./booking-wizard/ReviewStep";
import { SuccessView } from "./booking-wizard/SuccessView";

// The booking wizard for /book (account) and /p/$token (planner link). This file holds the
// state, data loading, validation and submit; each step's fields live in ./booking-wizard/.
export type { PlannerLink };

export function BookingWizard({ initialPackage, initialPresetId, link }: { initialPackage?: string; initialPresetId?: string; link?: PlannerLink }) {
  const { t } = useI18n();
  const { user } = useAuth();
  const [presetOpen, setPresetOpen] = useState(false);
  const [loadedPreset, setLoadedPreset] = useState<string | null>(null);
  const presetApplied = useRef(false);
  const packagesQ = usePackages();
  const qc = useQueryClient();
  const [step, setStep] = useState(0);
  const [f, setF] = useState<Form>(EMPTY);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<SubmitResult | null>(null);
  const set = <K extends keyof Form>(k: K, v: Form[K]) => setF((p) => ({ ...p, [k]: v }));
  const submitAuth = useServerFn(submitBooking);
  const submitToken = useServerFn(submitBookingByToken);
  const previewAuth = useServerFn(previewQuote);
  const previewToken = useServerFn(previewQuoteByToken);
  const submit = (a: { data: any }) => (link ? submitToken({ data: { token: link.token, booking: a.data } }) : submitAuth(a));
  const [serverQuote, setServerQuote] = useState<{ q: ReturnType<typeof buildQuote>; key: string } | null>(null);

  const staticQ = useStaticData(link?.token);
  const cfg = staticQ.data?.config;
  const dateQ = useDateData(f.event_date || null, link?.token);
  const dest = f.lat != null && f.lon != null ? { lat: f.lat, lon: f.lon } : null;
  const yr = useYardRoutes(staticQ.data?.yards, dest);
  const routeQ: RouteState = { data: yr.done && yr.nearest ? { km: yr.nearest.km, geometry: yr.nearest.geometry, method: yr.nearest.method } : undefined, isFetching: yr.loading, isLoading: yr.loading, isError: yr.error };

  const profileQ = useQuery({
    enabled: !link,
    queryKey: ["my-profile"],
    queryFn: async () => {
      const { data: u } = await supabase.auth.getUser();
      const { data } = await supabase.from("profiles").select("*").eq("id", u.user!.id).single();
      return data;
    },
  });
  // Only the signed-in planner's own places (staff could otherwise read everyone's).
  const presetsQ = useQuery({
    enabled: !link && !!user,
    queryKey: ["presets", user?.id],
    queryFn: async () => (await supabase.from("event_presets").select("*").eq("user_id", user!.id).order("created_at", { ascending: false })).data ?? [],
  });

  useEffect(() => {
    if (link) setF((x) => ({ ...x, company_name: x.company_name || link.company_name, billing_address: x.billing_address || link.billing_address }));
  }, [link]);

  // Prefill company details from profile
  useEffect(() => {
    const p = profileQ.data;
    if (!p) return;
    setF((x) => ({
      ...x,
      company_name: x.company_name || p.company_name,
      billing_address: x.billing_address || p.billing_address,
      contact_name: x.contact_name || p.full_name,
      contact_mobile: x.contact_mobile || p.phone,
    }));
  }, [profileQ.data]);

  const packages = packagesQ.data ?? [];
  const pkgOf = (slug: string) => packages.find((p) => p.slug === slug);
  const choosePackage = (slug: string) => {
    const p = pkgOf(slug);
    if (p) setF((x) => ({ ...x, package: slug, start_time: p.start_time.slice(0, 5), end_time: p.end_time.slice(0, 5) }));
    else set("package", "custom");
  };
  useEffect(() => {
    if (initialPackage && packagesQ.data && !f.package) choosePackage(initialPackage);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialPackage, packagesQ.data]);

  // Live quote via the pure engine
  const quote = useMemo(() => {
    if (!staticQ.data || !dateQ.data || !routeQ.data) return null;
    const p = toPayload(f);
    return buildQuote(
      {
        package: f.package || "custom",
        event_date: f.event_date,
        start_time: f.start_time || "12:00",
        end_time: f.end_time || "16:00",
        venue_type: (f.venue_type || "private_campus") as any,
        town: f.town,
        has_400v: f.has_400v ?? true,
        clearance_m: p.clearance_m ?? null,
        space_m2: p.space_m2 ?? 9999,
        guests: p.guests ?? 1,
        vegan: p.vegan ?? 0,
        gluten_free: p.gluten_free ?? 0,
        halal: p.halal ?? 0,
        espresso: f.espresso,
        distance_km: routeQ.data.km,
        yard_km: yr.yardKm,
        sales_to_public: f.sales_to_public,
        alcohol_served: f.alcohol_served,
      },
      _m(staticQ.data, dateQ.data),
      { preferTruckIds: f.truck_choice ?? undefined },
    );
  }, [f, staticQ.data, dateQ.data, routeQ.data?.km, JSON.stringify(yr.yardKm)]);

  const payloadKey = JSON.stringify(toPayload(f));
  useEffect(() => {
    if (step !== STEPS.length - 1) return;
    let alive = true;
    const data = toPayload(f) as any;
    (link ? previewToken({ data: { token: link.token, booking: data } }) : previewAuth({ data }))
      .then((q) => alive && setServerQuote({ q, key: payloadKey }))
      .catch(() => alive && setServerQuote(null));
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, payloadKey]);
  const shownQuote = step === STEPS.length - 1 && serverQuote?.key === payloadKey ? serverQuote.q : quote;

  const validate = (fields: string[] | null) => {
    const r = bookingSchema.safeParse(toPayload(f));
    const errs: Record<string, string> = {};
    if (!r.success)
      for (const i of r.error.issues) {
        const k = String(i.path[0]);
        if ((!fields || fields.includes(k)) && !errs[k]) errs[k] = i.message.startsWith("Required") || i.message.startsWith("Expected") || i.message.startsWith("Invalid input") ? "This field is required" : i.message;
      }
    if ((!fields || fields.includes("end_time")) && f.start_time && f.end_time && f.start_time === f.end_time) errs.end_time = "End time must differ from start time";
    if ((!fields || fields.includes("lat")) && (f.lat == null)) errs.address = "Pick an address from the suggestions so we can measure the road distance";
    if ((!fields || fields.includes("clearance_m")) && !f.no_clearance_limit && f.clearance_m === "") errs.clearance_m = "Enter the clearance or tick 'no height limit'";
    if ((!fields || fields.includes("approver_name")) && quote?.needsApproval) {
      if (!f.approver_name.trim()) errs.approver_name = "Orders above the approval threshold need a second approver";
      if (!f.approver_email.trim()) errs.approver_email = "Approver email is required";
    }
    setErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const next = () => {
    if (!validate(STEP_FIELDS[step])) return toast.error(t("Please complete the highlighted fields"));
    setStep((s) => Math.min(s + 1, STEPS.length - 1));
  };

  const doSubmit = async () => {
    if (!validate(null)) return toast.error(t("Some details are missing — please check each step"));
    setSubmitting(true);
    try {
      const res = await submit({ data: toPayload(f) as any });
      setResult(res);
      if (res.ok) {
        toast.success(t(res.status === "confirmed" ? "Booking confirmed!" : res.status === "permit_check" ? "Booking received — permit check by our team" : "Sent for client approval"));
        qc.invalidateQueries({ queryKey: ["my-bookings"] });
      } else if (res.leadCreated) toast.info(t("Our team will contact you about this location"));
      else toast.error(t(res.error ?? "This booking can't be processed yet"));
    } catch (e: any) {
      toast.error(e?.message ?? t("Something went wrong"));
    } finally {
      setSubmitting(false);
    }
  };

  const applyPreset = (p: any) => {
    setF((x) => ({
      ...x,
      venue_name: p.venue_name, address: p.address, town: p.town, county: "", state: "", lat: p.lat, lon: p.lon, venue_type: p.venue_type, has_400v: p.has_400v,
      no_clearance_limit: p.clearance_m == null, clearance_m: p.clearance_m == null ? "" : String(p.clearance_m), space_m2: String(p.space_m2),
      start_time: pkgOf(x.package) ? x.start_time : p.start_time.slice(0, 5), end_time: pkgOf(x.package) ? x.end_time : p.end_time.slice(0, 5),
      guests: String(p.guests), vegan: String(p.vegan), gluten_free: String(p.gluten_free), halal: String(p.halal),
    }));
    setErrors({});
    setPresetOpen(false);
    setLoadedPreset(p.label);
    toast.success(t("Loaded “{label}”: venue, times and guests are filled in.", { label: p.label }));
  };

  // /book?preset=<id> (from "Book here" on the profile page) loads that place once.
  useEffect(() => {
    if (presetApplied.current || !initialPresetId || !presetsQ.data) return;
    const p = presetsQ.data.find((x) => x.id === initialPresetId);
    presetApplied.current = true;
    if (p) applyPreset(p);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialPresetId, presetsQ.data]);

  if (result?.ok) return <SuccessView result={result} form={f} link={link} />;

  return (
    <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-semibold sm:text-4xl">{t("Book your food trucks")}</h1>
          <p className="text-muted-foreground">{link ? `${link.label} · ` : ""}{t("Every detail is required — your quote updates live.")}</p>
          {loadedPreset && (
            <p className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-primary/10 px-3 py-1 text-xs font-medium text-primary">
              <Bookmark className="size-3" /> {t("Using your saved place “{label}”", { label: loadedPreset })}
            </p>
          )}
        </div>
        {presetsQ.data && presetsQ.data.length > 0 && (
          <SavedPlaces presets={presetsQ.data} presetOpen={presetOpen} setPresetOpen={setPresetOpen} applyPreset={applyPreset} />
        )}
      </div>

      <ol className="mb-6 flex gap-1 overflow-x-auto pb-1">
        {STEPS.map((s, i) => (
          <li key={s}>
            <button type="button" onClick={() => i < step && setStep(i)} className={`flex items-center gap-2 whitespace-nowrap rounded-full px-3 py-1.5 text-xs font-medium transition-colors ${i === step ? "bg-gradient-primary text-primary-foreground" : i < step ? "bg-accent text-accent-foreground" : "text-muted-foreground"}`}>
              <span className="grid size-5 place-items-center rounded-full bg-background/30">{i < step ? <Check className="size-3" /> : i + 1}</span>
              {t(s)}
            </button>
          </li>
        ))}
      </ol>

      <div className="grid gap-6 lg:grid-cols-[1fr_380px]">
        <section className="glass rounded-3xl p-5 sm:p-8">
          <AnimatePresence mode="wait">
            <motion.div key={step} initial={{ opacity: 0, x: 24 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -24 }} transition={{ duration: 0.25 }} className="space-y-5">
              {step === 0 && <PackageStep f={f} errors={errors} packages={packages} choosePackage={choosePackage} />}
              {step === 1 && <DateStep f={f} set={set} errors={errors} cfg={cfg} quote={quote} />}
              {step === 2 && <VenueStep f={f} set={set} setF={setF} errors={errors} cfg={cfg} staticQ={staticQ} yr={yr} routeQ={routeQ} dest={dest} />}
              {step === 3 && <GuestsStep f={f} set={set} errors={errors} />}
              {step === 4 && <AddOnsStep f={f} set={set} cfg={cfg} />}
              {step === 5 && <CompanyStep f={f} set={set} errors={errors} cfg={cfg} quote={quote} />}
              {step === 6 && <ReviewStep f={f} set={set} pkgOf={pkgOf} shownQuote={shownQuote} staticQ={staticQ} result={result} />}
            </motion.div>
          </AnimatePresence>

          <div className="mt-8 flex justify-between gap-3">
            <Button variant="ghost" onClick={() => setStep((s) => Math.max(0, s - 1))} disabled={step === 0}><ChevronLeft /> {t("Back")}</Button>
            {step < STEPS.length - 1 ? (
              <Button variant="hero" onClick={next}>{t("Continue")} <ChevronRight /></Button>
            ) : (
              <Button variant="hero" onClick={doSubmit} disabled={submitting || !shownQuote?.ok}>{t(submitting ? "Submitting…" : shownQuote?.needsApproval ? "Send for approval" : "Confirm booking")}</Button>
            )}
          </div>
        </section>

        <aside className="lg:sticky lg:top-24 lg:self-start">
          <div className="glass rounded-3xl p-6">
            <h2 className="mb-4 text-xl font-semibold">{t("Live quote")}</h2>
            {!f.event_date || !dest ? (
              <p className="text-sm text-muted-foreground">{t("Pick a date and venue address to see your quote.")}</p>
            ) : (
              <QuoteSummary quote={shownQuote} loading={staticQ.isLoading || dateQ.isLoading || routeQ.isLoading} />
            )}
            {step === 6 && <p className="mt-3 text-xs text-muted-foreground">{serverQuote?.key === payloadKey ? t("Checked by our booking system.") : t("Checking with our booking system…")}</p>}
            {shownQuote && step === 6 && (
              <Button variant="outline" size="sm" className="mt-4 w-full" onClick={() => downloadQuotePdf({ ...toPayload(f), distance_km: routeQ.data!.km, distance_method: routeQ.data!.method } as any, shownQuote)}>
                <Download /> {t("Download quote PDF")}
              </Button>
            )}
          </div>
        </aside>
      </div>
    </main>
  );
}
