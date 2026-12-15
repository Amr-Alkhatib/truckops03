// The booking wizard's form state, its steps, and how the form becomes a booking payload.
import type { StaticData } from "@/lib/data";
import type { usePackages } from "@/hooks/use-packages";

export type Form = {
  package: string;
  truck_choice: string[] | null;
  event_date: string;
  start_time: string;
  end_time: string;
  venue_name: string;
  address: string;
  town: string;
  lat: number | null;
  lon: number | null;
  venue_type: "public_ground" | "private_campus" | "";
  has_400v: boolean | null;
  no_clearance_limit: boolean;
  clearance_m: string;
  space_m2: string;
  guests: string;
  vegan: string;
  gluten_free: string;
  halal: string;
  espresso: boolean;
  company_name: string;
  billing_address: string;
  po_number: string;
  contact_name: string;
  contact_mobile: string;
  approver_name: string;
  approver_email: string;
  county: string;
  state: string;
  sales_to_public: boolean;
  alcohol_served: boolean;
};

export const EMPTY: Form = {
  package: "", truck_choice: null, event_date: "", start_time: "", end_time: "", venue_name: "", address: "", town: "", lat: null, lon: null,
  venue_type: "", has_400v: null, no_clearance_limit: false, clearance_m: "", space_m2: "", guests: "", vegan: "0", gluten_free: "0", halal: "0",
  espresso: false, company_name: "", billing_address: "", po_number: "", contact_name: "", contact_mobile: "", approver_name: "", approver_email: "",
  county: "", state: "", sales_to_public: false, alcohol_served: false,
};

export const STEPS = ["Package", "Date & time", "Venue", "Guests & diet", "Add-ons", "Company", "Review"];
export const STEP_FIELDS: string[][] = [
  ["package"],
  ["event_date", "start_time", "end_time"],
  ["venue_name", "address", "town", "lat", "lon", "venue_type", "has_400v", "clearance_m", "space_m2"],
  ["guests", "vegan", "gluten_free", "halal"],
  ["espresso", "sales_to_public", "alcohol_served"],
  ["company_name", "billing_address", "po_number", "contact_name", "contact_mobile", "approver_name", "approver_email"],
  [],
];

export const num = (s: string) => (s.trim() === "" ? NaN : Number(s.replace(",", ".")));

export function toPayload(f: Form) {
  return {
    ...f,
    package: f.package || undefined,
    truck_choice: f.truck_choice ?? undefined,
    venue_type: f.venue_type || undefined,
    has_400v: f.has_400v ?? undefined,
    lat: f.lat ?? undefined,
    lon: f.lon ?? undefined,
    clearance_m: f.no_clearance_limit ? null : isNaN(num(f.clearance_m)) ? undefined : num(f.clearance_m),
    space_m2: isNaN(num(f.space_m2)) ? undefined : num(f.space_m2),
    guests: isNaN(num(f.guests)) ? undefined : num(f.guests),
    vegan: isNaN(num(f.vegan)) ? undefined : num(f.vegan),
    gluten_free: isNaN(num(f.gluten_free)) ? undefined : num(f.gluten_free),
    halal: isNaN(num(f.halal)) ? undefined : num(f.halal),
  };
}

export type PlannerLink = { token: string; label: string; company_name: string; billing_address: string };

export type SetField = <K extends keyof Form>(k: K, v: Form[K]) => void;
export type Config = StaticData["config"];
export type Pkg = NonNullable<ReturnType<typeof usePackages>["data"]>[number];
export type Dest = { lat: number; lon: number };
export type RouteState = {
  data: { km: number; geometry?: [number, number][]; method: string } | undefined;
  isFetching: boolean;
  isLoading: boolean;
  isError: boolean;
};
