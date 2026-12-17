"use client";
import { useActionState, useEffect, useMemo, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Box, ImagePlus, Plus, Trash2, Upload } from "lucide-react";
import { ActionForm } from "@/components/forms/action-form";
import { SubmitButton } from "@/components/forms/submit-button";
import { FormAlert } from "@/components/forms/form-alert";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input, Textarea } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { createClient } from "@/lib/supabase/client";
import { saveDish } from "@/features/menu/actions";
import { MENU_ALLERGENS, MENU_CATEGORIES, MENU_LANGS, formatTnd, makeId, parseTnd, pickText, type I18nText, type MenuGroup, type MenuLang } from "@/lib/menu/core";
import { MENU_BUCKET, MENU_LIBRARY, libraryAsset, menuAssetUrl } from "@/lib/menu/library";

export type DishRow = {
  id: string; key: string; category: string; name: I18nText; description: I18nText; price_millimes: number; kcal: number | null; spicy: number;
  prep_minutes: number; allergens: string[]; popular: boolean; available: boolean; sort: number; options: MenuGroup[];
  image_url: string | null; model_url: string | null; ios_model_url: string | null;
};

const sel = "h-10 w-full rounded-lg border border-border-strong bg-surface px-3 text-sm";
const MAX_BYTES = 15 * 1024 * 1024;
const TYPES: Record<string, string> = { jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp", glb: "model/gltf-binary", usdz: "model/vnd.usdz+zip" };

/** Uploads a photo or a 3D model to the business's folder of the public menu bucket and returns its public link. */
function useUpload(merchantId: string, supabaseUrl: string) {
  return async (file: File, kinds: string[]): Promise<{ url: string } | { error: string }> => {
    const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
    if (!kinds.includes(ext) || !TYPES[ext]) return { error: "file_type" };
    if (file.size > MAX_BYTES) return { error: "file_too_big" };
    const path = `${merchantId}/${crypto.randomUUID()}.${ext}`;
    const { error } = await createClient().storage.from(MENU_BUCKET).upload(path, file, { contentType: TYPES[ext], cacheControl: "31536000", upsert: false });
    return error ? { error: "upload_failed" } : { url: menuAssetUrl(supabaseUrl, path) };
  };
}

// ───────── sizes & extras ─────────

type EditChoice = { id: string; name: I18nText; price: string; default: boolean };
type EditGroup = { id: string; title: I18nText; required: boolean; max: number; choices: EditChoice[] };

const toEdit = (gs: MenuGroup[]): EditGroup[] => gs.map((g) => ({
  id: g.id, title: g.title, required: g.min > 0, max: g.max,
  choices: g.choices.map((c) => ({ id: c.id, name: c.name, price: c.price ? formatTnd(c.price) : "", default: !!c.default })),
}));

/** What the form sends: ids made from the names once, prices in millimes (NaN makes the server refuse the options). */
function toGroups(es: EditGroup[]): unknown[] {
  const gids = es.map((g) => g.id).filter(Boolean);
  return es.map((g) => {
    const gid = g.id || makeId(g.title.fr || g.title.en || "", gids);
    if (!g.id) gids.push(gid);
    const cids = g.choices.map((c) => c.id).filter(Boolean);
    const choices = g.choices.filter((c) => pickText(c.name)).map((c) => {
      const cid = c.id || makeId(c.name.fr || c.name.en || "", cids);
      if (!c.id) cids.push(cid);
      const p = parseTnd(c.price);
      return { id: cid, name: c.name, price: p === null ? 0 : p, ...(g.required && c.default && { default: true }) };
    });
    const max = g.required && g.max === 1 ? 1 : Math.max(1, Math.min(g.max, Math.max(1, choices.length)));
    return { id: gid, title: g.title, min: g.required ? 1 : 0, max, choices };
  });
}

function OptionsEditor({ initial, onChange }: { initial: MenuGroup[]; onChange: (json: string) => void }) {
  const t = useTranslations("tableMenu.dishes.options");
  const tf = useTranslations("tableMenu.dishes.form");
  const [groups, setGroups] = useState<EditGroup[]>(() => toEdit(initial));
  const [lang, setLang] = useState<MenuLang>("fr");
  useEffect(() => { onChange(JSON.stringify(toGroups(groups))); }, [groups, onChange]);
  const upd = (gi: number, f: (g: EditGroup) => EditGroup) => setGroups((gs) => gs.map((g, i) => (i === gi ? f(g) : g)));
  const updC = (gi: number, ci: number, f: (c: EditChoice) => EditChoice) => upd(gi, (g) => ({ ...g, choices: g.choices.map((c, i) => (i === ci ? f(c) : c)) }));
  const blank = (): EditChoice => ({ id: "", name: {}, price: "", default: false });
  const preset = (kind: "size" | "extras") => setGroups((gs) => [...gs, kind === "size"
    ? { id: "", title: { fr: "Taille", ar: "الحجم", en: "Size" }, required: true, max: 1, choices: [{ ...blank(), default: true }, blank()] }
    : { id: "", title: { fr: "Suppléments", ar: "إضافات", en: "Extras" }, required: false, max: 3, choices: [blank(), blank()] }]);

  return (
    <div className="space-y-3 rounded-2xl border border-border p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div><div className="text-sm font-semibold">{t("title")}</div><p className="mt-0.5 max-w-md text-xs text-fg-muted">{t("hint")}</p></div>
        <div className="flex gap-1 rounded-lg bg-surface-muted p-0.5 text-xs">
          {MENU_LANGS.map((l) => <button type="button" key={l} onClick={() => setLang(l)} className={cn("rounded-md px-2 py-1 font-medium", lang === l ? "bg-surface shadow-sm" : "text-fg-muted")}>{tf(l)}</button>)}
        </div>
      </div>
      {groups.map((g, gi) => (
        <div key={gi} className="space-y-2 rounded-xl bg-surface-sunken p-3" data-testid="option-group">
          <div className="flex flex-wrap items-end gap-2">
            <Field label={t("groupName")} className="min-w-40 flex-1">
              <Input value={g.title[lang] ?? ""} dir={lang === "ar" ? "rtl" : "ltr"} maxLength={60} placeholder={pickText(g.title)} onChange={(e) => upd(gi, (x) => ({ ...x, title: { ...x.title, [lang]: e.target.value } }))} />
            </Field>
            <label className="flex h-10 items-center gap-2 text-sm"><input type="checkbox" checked={g.required} onChange={(e) => upd(gi, (x) => ({ ...x, required: e.target.checked }))} />{t("required")}</label>
            <Field label={t("maxChoices")} className="w-24">
              <Input type="number" min={1} max={20} value={g.max} onChange={(e) => upd(gi, (x) => ({ ...x, max: Math.max(1, Math.min(20, Number(e.target.value) || 1)) }))} />
            </Field>
            <Button type="button" size="icon" variant="ghost" aria-label={t("removeGroup")} onClick={() => setGroups((gs) => gs.filter((_, i) => i !== gi))}><Trash2 /></Button>
          </div>
          {g.choices.map((c, ci) => (
            <div key={ci} className="flex items-center gap-2">
              <Input className="flex-1" value={c.name[lang] ?? ""} dir={lang === "ar" ? "rtl" : "ltr"} maxLength={60} placeholder={pickText(c.name) || t("choiceName")} aria-label={t("choiceName")}
                onChange={(e) => updC(gi, ci, (x) => ({ ...x, name: { ...x.name, [lang]: e.target.value } }))} />
              <Input className="w-24" value={c.price} inputMode="decimal" dir="ltr" placeholder={t("choicePrice")} aria-label={t("choicePrice")} onChange={(e) => updC(gi, ci, (x) => ({ ...x, price: e.target.value }))} />
              {g.required && (
                <label className="flex items-center gap-1 text-xs whitespace-nowrap"><input type={g.max === 1 ? "radio" : "checkbox"} name={`def-${gi}`} checked={c.default}
                  onChange={(e) => upd(gi, (x) => ({ ...x, choices: x.choices.map((y, i) => (i === ci ? { ...y, default: e.target.checked } : g.max === 1 ? { ...y, default: false } : y)) }))} />{t("default")}</label>
              )}
              <Button type="button" size="icon" variant="ghost" aria-label={t("removeChoice")} onClick={() => upd(gi, (x) => ({ ...x, choices: x.choices.filter((_, i) => i !== ci) }))}><Trash2 /></Button>
            </div>
          ))}
          <Button type="button" size="xs" variant="secondary" onClick={() => upd(gi, (x) => ({ ...x, choices: [...x.choices, blank()] }))}><Plus />{t("addChoice")}</Button>
        </div>
      ))}
      {groups.length < 10 && (
        <div className="flex flex-wrap gap-2">
          <Button type="button" size="sm" variant="secondary" onClick={() => preset("size")}><Plus />{t("addSize")}</Button>
          <Button type="button" size="sm" variant="secondary" onClick={() => preset("extras")}><Plus />{t("addExtras")}</Button>
        </div>
      )}
    </div>
  );
}

// ───────── the dish form ─────────

export function DishForm({ dish, merchantId, supabaseUrl, onDone }: { dish: DishRow | null; merchantId: string; supabaseUrl: string; onDone: () => void }) {
  const t = useTranslations("tableMenu.dishes");
  const te = useTranslations("tableMenu.errors");
  const [state, action] = useActionState(saveDish, null);
  const upload = useUpload(merchantId, supabaseUrl);
  const libKey = useMemo(() => MENU_LIBRARY.find((l) => dish?.model_url === libraryAsset(supabaseUrl, l.key).model_url)?.key ?? "", [dish, supabaseUrl]);
  const [image, setImage] = useState(dish?.image_url ?? "");
  const [model, setModel] = useState({ glb: dish?.model_url ?? "", usdz: dish?.ios_model_url ?? "" });
  const [mode, setMode] = useState<"none" | "library" | "own">(dish?.model_url ? (libKey ? "library" : "own") : "none");
  const [lib, setLib] = useState(libKey || "pizza");
  const [busy, setBusy] = useState<string | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [options, setOptions] = useState(JSON.stringify(dish?.options ?? []));
  const done = useRef(false);
  useEffect(() => { if (state?.ok && !done.current) { done.current = true; onDone(); } }, [state, onDone]);

  const pickLibrary = (key: string, withPhoto: boolean) => {
    const a = libraryAsset(supabaseUrl, key);
    setLib(key); setModel({ glb: a.model_url, usdz: a.ios_model_url });
    if (withPhoto || !image) setImage(a.image_url);
  };
  const onFile = async (file: File | undefined, kind: "image" | "glb" | "usdz") => {
    if (!file) return;
    setBusy(kind); setUploadError(null);
    const r = await upload(file, kind === "image" ? ["jpg", "jpeg", "png", "webp"] : [kind]);
    setBusy(null);
    if ("error" in r) { setUploadError(r.error); return; }
    if (kind === "image") setImage(r.url); else setModel((m) => ({ ...m, [kind]: r.url }));
  };
  const links = mode === "none" ? { glb: "", usdz: "" } : model;
  const err = state?.error ?? uploadError;

  return (
    <ActionForm action={action} className="space-y-5">
      <FormAlert>{err ? te(err as "generic") : null}</FormAlert>
      {dish && <input type="hidden" name="id" value={dish.id} />}
      <input type="hidden" name="image_url" value={image} />
      <input type="hidden" name="model_url" value={links.glb} />
      <input type="hidden" name="ios_model_url" value={links.glb ? links.usdz : ""} />
      <input type="hidden" name="options" value={options} />

      <Field label={t("form.names")} hint={t("form.namesHint")} error={state?.fieldErrors?.name ? te("name_required") : undefined}>
        <div className="grid gap-2 sm:grid-cols-3">
          {MENU_LANGS.map((l) => <Input key={l} name={`name_${l}`} maxLength={80} dir={l === "ar" ? "rtl" : "ltr"} placeholder={t(`form.${l}`)} aria-label={`${t("form.names")} · ${t(`form.${l}`)}`} defaultValue={dish?.name[l] ?? ""} />)}
        </div>
      </Field>
      <Field label={t("form.descriptions")} optional={t("form.optional")}>
        <div className="grid gap-2 sm:grid-cols-3">
          {MENU_LANGS.map((l) => <Textarea key={l} name={`description_${l}`} maxLength={400} className="min-h-20" dir={l === "ar" ? "rtl" : "ltr"} placeholder={t(`form.${l}`)} aria-label={`${t("form.descriptions")} · ${t(`form.${l}`)}`} defaultValue={dish?.description[l] ?? ""} />)}
        </div>
      </Field>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Field label={t("form.category")} htmlFor="d-cat">
          <select id="d-cat" name="category" className={sel} defaultValue={dish?.category ?? "mains"}>{MENU_CATEGORIES.map((c) => <option key={c} value={c}>{t(`categories.${c}`)}</option>)}</select>
        </Field>
        <Field label={t("form.price")} htmlFor="d-price" error={state?.fieldErrors?.price ? te("invalid_price") : undefined}>
          <div className="relative"><Input id="d-price" name="price" required inputMode="decimal" dir="ltr" className="pe-12" defaultValue={dish ? formatTnd(dish.price_millimes) : ""} placeholder="12.5" /><span className="pointer-events-none absolute end-3 top-1/2 -translate-y-1/2 text-xs text-fg-muted">TND</span></div>
        </Field>
        <Field label={t("form.prep")} htmlFor="d-prep"><Input id="d-prep" name="prep_minutes" type="number" min={0} max={240} defaultValue={dish?.prep_minutes ?? 10} /></Field>
        <Field label={t("form.kcal")} htmlFor="d-kcal" optional={t("form.optional")}><Input id="d-kcal" name="kcal" type="number" min={0} max={10000} defaultValue={dish?.kcal ?? ""} /></Field>
        <Field label={t("form.spicy")} htmlFor="d-spicy">
          <select id="d-spicy" name="spicy" className={sel} defaultValue={dish?.spicy ?? 0}>{[0, 1, 2].map((n) => <option key={n} value={n}>{t(`form.spicyLevels.${n}` as "form.spicyLevels.0")}</option>)}</select>
        </Field>
        <Field label={t("form.sort")} htmlFor="d-sort" hint={t("form.sortHint")} className="sm:col-span-2"><Input id="d-sort" name="sort" type="number" min={-9999} max={9999} defaultValue={dish?.sort ?? 0} /></Field>
      </div>

      <fieldset>
        <legend className="mb-2 text-[13px] font-medium">{t("form.allergens")}</legend>
        <div className="flex flex-wrap gap-2">
          {MENU_ALLERGENS.map((a) => (
            <label key={a} className="flex items-center gap-1.5 rounded-full border border-border px-3 py-1 text-sm has-[:checked]:border-ink-900 has-[:checked]:bg-surface-sunken">
              <input type="checkbox" name="allergens" value={a} defaultChecked={dish?.allergens.includes(a)} />{t(`allergens.${a}`)}
            </label>
          ))}
        </div>
      </fieldset>

      <div className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
        <label className="flex items-center gap-2"><input type="checkbox" name="available" defaultChecked={dish?.available ?? true} />{t("form.available")}</label>
        <label className="flex items-center gap-2"><input type="checkbox" name="popular" defaultChecked={dish?.popular ?? false} />{t("form.popular")}<span className="text-xs text-fg-muted">· {t("form.popularHint")}</span></label>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <div className="space-y-2 rounded-2xl border border-border p-4">
          <div className="text-sm font-semibold">{t("form.photo")}</div>
          <p className="text-xs text-fg-muted">{t("form.photoHint")}</p>
          <div className="flex items-center gap-3">
            <div className="grid size-20 shrink-0 place-items-center overflow-hidden rounded-xl bg-surface-sunken">
              {/* eslint-disable-next-line @next/next/no-img-element -- a link from the public menu bucket */}
              {image ? <img src={image} alt="" className="size-full object-cover" /> : <ImagePlus className="size-6 text-fg-muted" />}
            </div>
            <div className="flex flex-col gap-1.5">
              <Button type="button" size="sm" variant="secondary" asChild><label className="cursor-pointer"><Upload />{busy === "image" ? t("form.uploading") : t("form.upload")}<input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={(e) => onFile(e.target.files?.[0], "image")} /></label></Button>
              {image && <Button type="button" size="xs" variant="ghost" onClick={() => setImage("")}>{t("form.remove")}</Button>}
            </div>
          </div>
        </div>

        <div className="space-y-2 rounded-2xl border border-border p-4">
          <div className="flex items-center gap-2 text-sm font-semibold"><Box className="size-4" />{t("form.model")}</div>
          <p className="text-xs text-fg-muted">{t("form.modelHint")}</p>
          <div className="flex gap-1 rounded-lg bg-surface-muted p-0.5 text-xs">
            {(["none", "library", "own"] as const).map((m) => (
              <button type="button" key={m} className={cn("flex-1 rounded-md px-2 py-1.5 font-medium", mode === m ? "bg-surface shadow-sm" : "text-fg-muted")}
                onClick={() => { setMode(m); if (m === "library") pickLibrary(lib, false); if (m === "own" && libKey) setModel({ glb: "", usdz: "" }); }}>
                {t(m === "none" ? "form.modelNone" : m === "library" ? "form.modelLibrary" : "form.modelOwn")}
              </button>
            ))}
          </div>
          {mode === "library" && (
            <div className="grid grid-cols-4 gap-1.5" role="radiogroup" aria-label={t("form.modelLibrary")}>
              {MENU_LIBRARY.map((l) => (
                <button type="button" key={l.key} role="radio" aria-checked={lib === l.key} title={pickText(l.name)} onClick={() => pickLibrary(l.key, true)}
                  className={cn("overflow-hidden rounded-lg border-2 bg-surface-sunken", lib === l.key ? "border-ink-900 dark:border-lime-300" : "border-transparent")}>
                  {/* eslint-disable-next-line @next/next/no-img-element -- library thumbnails from the public menu bucket */}
                  <img src={libraryAsset(supabaseUrl, l.key).image_url} alt={pickText(l.name)} className="aspect-square w-full object-cover" loading="lazy" />
                </button>
              ))}
            </div>
          )}
          {mode === "own" && (
            <div className="space-y-2 text-sm">
              {(["glb", "usdz"] as const).map((k) => (
                <div key={k} className="flex items-center justify-between gap-2">
                  <span className={cn("truncate", !model[k] && "text-fg-muted")}>{t(`form.${k}`)}{model[k] ? " ✓" : ""}</span>
                  <Button type="button" size="xs" variant="secondary" asChild><label className="cursor-pointer"><Upload />{busy === k ? t("form.uploading") : t("form.upload")}<input type="file" accept={`.${k}`} className="sr-only" onChange={(e) => onFile(e.target.files?.[0], k)} /></label></Button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <OptionsEditor initial={dish?.options ?? []} onChange={setOptions} />

      <div className="flex justify-end"><SubmitButton disabled={!!busy}>{t("form.save")}</SubmitButton></div>
    </ActionForm>
  );
}
