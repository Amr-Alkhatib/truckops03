import { Sparkles } from "lucide-react";
import { useI18n } from "@/lib/i18n";
import type { Form, Pkg } from "./form";

// Step 1: pick a package, or a custom event.
export function PackageStep({ f, errors, packages, choosePackage }: { f: Form; errors: Record<string, string>; packages: Pkg[]; choosePackage: (slug: string) => void }) {
  const { t } = useI18n();
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {packages.map((p) => (
        <button key={p.id} type="button" onClick={() => choosePackage(p.slug)} className={`relative rounded-2xl border p-6 text-left transition-all ${f.package === p.slug ? "border-primary shadow-elegant" : "hover:border-primary/50"}`}>
          {p.bestseller && <span className="absolute right-4 top-4 inline-flex items-center gap-1 rounded-full bg-gradient-primary px-2.5 py-0.5 text-xs font-semibold text-primary-foreground"><Sparkles className="size-3" />{t("Best-seller")}</span>}
          <h3 className="text-2xl font-semibold">{p.name}</h3>
          <p className="mt-1 text-muted-foreground">{p.start_time.slice(0, 5)}–{p.end_time.slice(0, 5)} · {t("one click")}</p>
          {p.description && <p className="mt-2 text-sm text-muted-foreground">{p.description}</p>}
        </button>
      ))}
      <button type="button" onClick={() => choosePackage("custom")} className={`rounded-2xl border p-6 text-left transition-all ${f.package === "custom" ? "border-primary shadow-elegant" : "hover:border-primary/50"}`}>
        <h3 className="text-2xl font-semibold">{t("Custom event")}</h3>
        <p className="mt-1 text-muted-foreground">{t("Your times, your format.")}</p>
      </button>
      {errors.package && <p className="text-sm text-destructive">{t("Choose a package to continue")}</p>}
    </div>
  );
}
