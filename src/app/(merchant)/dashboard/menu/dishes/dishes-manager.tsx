"use client";
import { useCallback, useState, useTransition } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Box, Pencil, Plus, Sparkles, Trash2, UtensilsCrossed } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { EmptyState } from "@/components/ui/states";
import { Switch } from "@/components/ui/switch";
import { addExampleDishes, deleteDish, setDishAvailable } from "@/features/menu/actions";
import { MENU_CATEGORIES, formatTnd, pickText } from "@/lib/menu/core";
import { DishForm, type DishRow } from "./dish-form";

export function DishesManager({ dishes, merchantId, supabaseUrl }: { dishes: DishRow[]; merchantId: string; supabaseUrl: string }) {
  const t = useTranslations("tableMenu");
  const locale = useLocale();
  const [editing, setEditing] = useState<DishRow | "new" | null>(null);
  const [formKey, setFormKey] = useState(0);
  const [pending, start] = useTransition();
  const run = (p: Promise<{ ok: boolean; error?: string }>, okMsg?: string) => start(async () => {
    const r = await p;
    if (r.ok) { if (okMsg) toast.success(okMsg); } else toast.error(t(`errors.${r.error}` as "errors.generic"));
  });
  const open = (d: DishRow | "new") => { setFormKey((k) => k + 1); setEditing(d); };
  const onDone = useCallback(() => { setEditing(null); toast.success(t("dishes.saved")); }, [t]);

  const examples = <Button variant="secondary" disabled={pending} onClick={() => run(addExampleDishes(), t("dishes.examplesAdded"))}><Sparkles />{t("dishes.examples")}</Button>;
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap justify-end gap-2">{dishes.length > 0 && examples}<Button onClick={() => open("new")}><Plus />{t("dishes.new")}</Button></div>
      {!dishes.length ? <EmptyState icon={<UtensilsCrossed />} title={t("dishes.emptyTitle")} description={t("dishes.empty")} action={examples} /> : MENU_CATEGORIES.map((c) => {
        const list = dishes.filter((d) => d.category === c);
        if (!list.length) return null;
        return (
          <section key={c} className="space-y-3">
            <h2 className="text-sm font-semibold uppercase tracking-[0.12em] text-fg-muted">{t(`dishes.categories.${c}`)}</h2>
            <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
              {list.map((d) => (
                <article key={d.id} data-testid="menu-dish" className="flex gap-3 rounded-2xl border border-border bg-surface p-3">
                  <div className="size-20 shrink-0 overflow-hidden rounded-xl bg-surface-sunken">
                    {/* eslint-disable-next-line @next/next/no-img-element -- a link from the public menu bucket */}
                    {d.image_url && <img src={d.image_url} alt="" className="size-full object-cover" loading="lazy" />}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="truncate font-medium">{pickText(d.name, locale)}</h3>
                      <span className="shrink-0 text-sm font-semibold" dir="ltr">{formatTnd(d.price_millimes)} TND</span>
                    </div>
                    <div className="mt-1 flex flex-wrap gap-1">
                      {d.model_url && <Badge tone="lime"><Box />{t("dishes.has3d")}</Badge>}
                      {d.popular && <Badge tone="ink">★</Badge>}
                      <Badge>{t("dishes.optionsCount", { count: d.options.length })}</Badge>
                    </div>
                    <div className="mt-2 flex items-center justify-between gap-2">
                      <label className="flex items-center gap-2 text-xs text-fg-muted">
                        <Switch checked={d.available} disabled={pending} onCheckedChange={(v) => run(setDishAvailable(d.id, v))} aria-label={t("dishes.available")} />
                        {d.available ? t("dishes.available") : t("dishes.hidden")}
                      </label>
                      <div className="flex">
                        <Button size="icon" variant="ghost" aria-label={t("dishes.edit")} onClick={() => open(d)}><Pencil /></Button>
                        <Button size="icon" variant="ghost" aria-label={t("dishes.delete")} disabled={pending} onClick={() => { if (confirm(t("dishes.deleteConfirm"))) run(deleteDish(d.id), t("dishes.deleted")); }}><Trash2 /></Button>
                      </div>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          </section>
        );
      })}
      <Dialog open={!!editing} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent title={editing === "new" ? t("dishes.form.titleNew") : t("dishes.form.titleEdit")} className="max-h-[92dvh] overflow-y-auto sm:max-w-3xl">
          {editing && <DishForm key={formKey} dish={editing === "new" ? null : editing} merchantId={merchantId} supabaseUrl={supabaseUrl} onDone={onDone} />}
        </DialogContent>
      </Dialog>
    </div>
  );
}
