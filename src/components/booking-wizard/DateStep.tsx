import { CalendarIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Field } from "@/components/Field";
import { useI18n } from "@/lib/i18n";
import { eur, formatDateDE, type Quote } from "@/lib/engine";
import type { Config, Form, SetField } from "./form";

// Step 2: date and times, with the crew-hours warning.
export function DateStep({ f, set, errors, cfg, quote }: { f: Form; set: SetField; errors: Record<string, string>; cfg: Config | undefined; quote: Quote | null }) {
  const { t } = useI18n();
  return (
    <>
      <Field label="Event date" error={errors.event_date}>
        <Popover>
          <PopoverTrigger asChild>
            <Button variant="outline" className="w-full justify-start font-normal"><CalendarIcon />{f.event_date ? formatDateDE(f.event_date) : t("DD.MM.YYYY")}</Button>
          </PopoverTrigger>
          <PopoverContent className="w-auto p-0" align="start">
            <Calendar mode="single" weekStartsOn={1} disabled={{ before: new Date() }} selected={f.event_date ? new Date(f.event_date + "T12:00:00") : undefined}
              onSelect={(d) => d && set("event_date", `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`)} />
          </PopoverContent>
        </Popover>
      </Field>
      <div className="grid grid-cols-2 gap-4">
        <Field label="Start time" error={errors.start_time}><Input type="time" value={f.start_time} onChange={(e) => set("start_time", e.target.value)} /></Field>
        <Field label="End time" error={errors.end_time} hint="Past midnight is fine"><Input type="time" value={f.end_time} onChange={(e) => set("end_time", e.target.value)} /></Field>
      </div>
      {cfg && f.start_time && f.end_time && quote && quote.durationHours > cfg.crew_max_hours && (
        <p className="rounded-xl bg-warning/15 p-3 text-sm">
          {t("Your event lasts {h} h. Our crews work max {max} h per event, so", { h: quote.durationHours.toFixed(1), max: cfg.crew_max_hours })}{" "}
          {cfg.second_crew_enabled ? t("a second crew shift ({fee} per vehicle) is added.", { fee: eur(cfg.second_crew_fee_per_truck) }) : t("this length can't be booked right now.")}
        </p>
      )}
    </>
  );
}
