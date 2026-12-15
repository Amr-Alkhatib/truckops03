import { Bookmark } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useI18n } from "@/lib/i18n";
import type { Tables } from "@/integrations/supabase/types";

type Preset = Tables<"event_presets">;

// "Use a saved place": the signed-in planner's presets.

export function SavedPlaces({ presets, presetOpen, setPresetOpen, applyPreset }: { presets: Preset[]; presetOpen: boolean; setPresetOpen: (open: boolean) => void; applyPreset: (p: Preset) => void }) {
  const { t } = useI18n();
  return (
    <Popover open={presetOpen} onOpenChange={setPresetOpen}>
      <PopoverTrigger asChild><Button variant="glass"><Bookmark /> {t("Use a saved place")}</Button></PopoverTrigger>
      <PopoverContent align="end" className="w-80 p-2">
        {presets.map((p) => (
          <button key={p.id} className="w-full rounded-lg p-3 text-left hover:bg-accent" onClick={() => applyPreset(p)}>
            <p className="font-medium">{p.label}</p>
            <p className="truncate text-xs text-muted-foreground">{p.venue_name} · {t("{n} guests", { n: p.guests })}</p>
          </button>
        ))}
      </PopoverContent>
    </Popover>
  );
}
