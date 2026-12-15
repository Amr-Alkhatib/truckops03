import type { Dispatch, SetStateAction } from "react";
import { Input } from "@/components/ui/input";
import { Field, YesNo } from "@/components/Field";
import { AddressAutocomplete } from "@/components/AddressAutocomplete";
import { RouteMap } from "@/components/RouteMap";
import type { useStaticData, useYardRoutes } from "@/hooks/use-engine";
import { useI18n } from "@/lib/i18n";
import { formatDateDE } from "@/lib/engine";
import { todayISO } from "@/lib/data";
import type { Config, Dest, Form, RouteState, SetField } from "./form";

// Step 3: venue, address with road distance from each yard, power, clearance and space.
export function VenueStep({ f, set, setF, errors, cfg, staticQ, yr, routeQ, dest }: { f: Form; set: SetField; setF: Dispatch<SetStateAction<Form>>; errors: Record<string, string>; cfg: Config | undefined; staticQ: ReturnType<typeof useStaticData>; yr: ReturnType<typeof useYardRoutes>; routeQ: RouteState; dest: Dest | null }) {
  const { t } = useI18n();
  return (
    <>
      <Field label="Venue name" error={errors.venue_name}><Input value={f.venue_name} onChange={(e) => set("venue_name", e.target.value)} placeholder={t("e.g. Campus Vaihingen, Building 3")} /></Field>
      <Field label="Venue address" error={errors.address || errors.town} hint={t("Address suggestions and the map come from OpenStreetMap.")}>
        <AddressAutocomplete value={f.address} onType={(v) => setF((x) => ({ ...x, address: v, lat: null, lon: null, town: "", county: "", state: "" }))} onSelect={(r) => setF((x) => ({ ...x, address: r.label, lat: r.lat, lon: r.lon, town: r.town, county: r.county, state: r.state }))} />
      </Field>
      {cfg && (
        <div className="space-y-2">
          <RouteMap depot={yr.nearest?.yard ?? staticQ.data!.yards[0]} dest={dest} geometry={routeQ.data?.geometry} labels={{ depot: t("Depot"), venue: t("Venue") }} />
          {routeQ.isFetching && <p className="text-xs text-muted-foreground">{t("Measuring road distance…")}</p>}
          {routeQ.data && (
            <p className="text-sm">
              {staticQ.data!.yards.filter((y) => y.status !== "closed").map((y, i) => (
                <span key={y.id}>{i > 0 && " · "}<strong>{yr.yardKm[y.id] != null ? `${Number(yr.yardKm[y.id]).toFixed(1)} km` : "?"}</strong> {t("from our {yard}", { yard: t(y.name) })}{y.active_from && y.active_from > todayISO() ? ` (${t("opens {date}", { date: formatDateDE(y.active_from) })})` : ""}</span>
              ))}
              {" "}· {t("town")}: <strong>{f.town || t("unknown")}</strong>
            </p>
          )}
          {routeQ.isError && <p className="text-sm text-destructive">{t("We couldn't measure the road distance. Try again shortly.")}</p>}
        </div>
      )}
      <Field label="Venue type" error={errors.venue_type}>
        <div className="grid grid-cols-2 gap-2">
          {([["public_ground", "Public ground"], ["private_campus", "Private company campus"]] as const).map(([v, l]) => (
            <button key={v} type="button" onClick={() => set("venue_type", v)} className={`rounded-xl border px-4 py-2.5 text-sm font-medium ${f.venue_type === v ? "border-primary bg-primary/10 text-primary" : "hover:bg-accent"}`}>{t(l)}</button>
          ))}
        </div>
      </Field>
      <Field label="400V power available on site?" error={errors.has_400v}><YesNo value={f.has_400v} onChange={(v) => set("has_400v", v)} /></Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Overhead clearance (m)" error={errors.clearance_m}>
          <Input inputMode="decimal" disabled={f.no_clearance_limit} value={f.clearance_m} onChange={(e) => set("clearance_m", e.target.value)} placeholder={t("e.g. 3.5")} />
          <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={f.no_clearance_limit} onChange={(e) => set("no_clearance_limit", e.target.checked)} /> {t("No height limit (open air)")}</label>
        </Field>
        <Field label="Space available (m²)" error={errors.space_m2}><Input inputMode="decimal" value={f.space_m2} onChange={(e) => set("space_m2", e.target.value)} placeholder={t("e.g. 80")} /></Field>
      </div>
    </>
  );
}
