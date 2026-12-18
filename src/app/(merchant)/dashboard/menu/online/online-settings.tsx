"use client";
import { useActionState, useCallback, useEffect, useMemo, useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import QRCode from "qrcode";
import { Bike, Copy, Download, ExternalLink, LocateFixed, MapPin, UserPlus } from "lucide-react";
import { toast } from "sonner";
import { ActionForm } from "@/components/forms/action-form";
import { SubmitButton } from "@/components/forms/submit-button";
import { FormAlert } from "@/components/forms/form-alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { LiveMap, type MapPin as Pin } from "@/components/maps";
import { saveOnlineSettings, driverRoleId } from "@/features/menu/online-actions";
import { inviteMember } from "@/features/team/actions";
import { formatTnd } from "@/lib/menu/core";
import { deliveryFee, onlineUrl } from "@/lib/menu/delivery";
import type { MenuSettingsRow } from "@/lib/menu/server";

type Driver = { user_id: string; name: string; email: string; active_orders: number };
const TUNIS = { lat: 36.8065, lng: 10.1815 };

function Qr({ url }: { url: string }) {
  const [svg, setSvg] = useState("");
  useEffect(() => { QRCode.toString(url, { type: "svg", margin: 1, errorCorrectionLevel: "M", color: { dark: "#101828", light: "#FFFFFF" } }).then(setSvg); }, [url]);
  // svg is generated locally by the qrcode library from our own URL
  return <div className="aspect-square w-full [&_svg]:size-full" dangerouslySetInnerHTML={{ __html: svg }} />;
}

export function OnlineSettings({ settings, base, slug, merchantName, canTeam, locationPin, drivers }: {
  settings: MenuSettingsRow; base: string; slug: string; merchantName: string; canTeam: boolean;
  locationPin: { lat: number; lng: number; name: string } | null; drivers: Driver[];
}) {
  const t = useTranslations("tableMenu.online");
  const te = useTranslations("tableMenu.errors");
  const [state, action] = useActionState(saveOnlineSettings, null);
  const link = onlineUrl(base, slug);
  const [pin, setPin] = useState(settings.store_lat != null && settings.store_lng != null ? { lat: settings.store_lat, lng: settings.store_lng } : null);
  const [fees, setFees] = useState({
    base_fee: settings.delivery_base_fee_millimes != null ? formatTnd(settings.delivery_base_fee_millimes) : "",
    base_km: settings.delivery_base_km != null ? String(settings.delivery_base_km) : "",
    per_km: settings.delivery_per_km_millimes != null ? formatTnd(settings.delivery_per_km_millimes) : "",
    max_km: String(settings.delivery_max_km),
  });
  const [fitKey, setFitKey] = useState(0);
  useEffect(() => { if (state?.ok) toast.success(t("saved")); }, [state, t]);

  const move = useCallback((lat: number, lng: number) => setPin({ lat: +lat.toFixed(6), lng: +lng.toFixed(6) }), []);
  const pins = useMemo<Pin[]>(() => (pin ? [{ id: "store", kind: "store", lat: pin.lat, lng: pin.lng, label: merchantName, draggable: true, onMove: move }] : []), [pin, merchantName, move]);
  const num = (s: string) => Number(s.replace(",", "."));
  const filled = [fees.base_fee, fees.base_km, fees.per_km].every((s) => s.trim() !== "" && Number.isFinite(num(s)) && num(s) >= 0);
  const example = (km: number) => formatTnd(deliveryFee(km, { baseFee: num(fees.base_fee) * 1000, baseKm: num(fees.base_km), perKm: num(fees.per_km) * 1000 }));
  const locateMe = () => navigator.geolocation?.getCurrentPosition((p) => { move(p.coords.latitude, p.coords.longitude); setFitKey((k) => k + 1); }, () => toast.error(t("locateFailed")), { enableHighAccuracy: true, timeout: 12000 });

  async function downloadQr() {
    const a = document.createElement("a");
    a.href = await QRCode.toDataURL(link, { width: 1200, margin: 2, color: { dark: "#101828", light: "#FFFFFF" } });
    a.download = `menu-${slug}-commande.png`; a.click();
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader><CardTitle>{t("linkTitle")}</CardTitle><CardDescription>{t("linkHint")}</CardDescription></CardHeader>
        <CardContent className="grid gap-5 sm:grid-cols-[minmax(0,1fr)_160px]">
          <div className="space-y-3">
            <div className="flex gap-2">
              <Input readOnly value={link} dir="ltr" className="font-mono text-xs" onFocus={(e) => e.currentTarget.select()} data-testid="online-link" />
              <Button type="button" variant="secondary" aria-label={t("copy")} onClick={() => navigator.clipboard.writeText(link).then(() => toast.success(t("copied")))}><Copy /></Button>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button asChild variant="secondary" size="sm"><a href={link} target="_blank" rel="noopener"><ExternalLink />{t("open")}</a></Button>
              <Button type="button" variant="secondary" size="sm" onClick={downloadQr}><Download />{t("downloadQr")}</Button>
            </div>
            {!settings.online_enabled && <p className="rounded-xl bg-warning-50 p-3 text-xs text-warning-700 dark:bg-warning-500/15 dark:text-warning-500">{t("offHint")}</p>}
          </div>
          <div className="w-40 rounded-xl border border-border bg-white p-2"><Qr url={link} /></div>
        </CardContent>
      </Card>

      <ActionForm action={action} className="space-y-6">
        <FormAlert>{state?.error ? te(state.error as "generic") : null}</FormAlert>
        <div className="grid gap-3 md:grid-cols-3">
          {([["online_enabled", settings.online_enabled, "enable", "enableHint"], ["pickup_enabled", settings.pickup_enabled, "pickup", "pickupHint"], ["delivery_enabled", settings.delivery_enabled, "delivery", "deliveryHint"]] as const).map(([name, on, label, hint]) => (
            <label key={name} className="flex items-start gap-3 rounded-2xl border border-border bg-surface p-4">
              <input type="checkbox" name={name} defaultChecked={on} className="mt-1 size-4" />
              <span><span className="block text-sm font-medium">{t(label)}</span><span className="block text-xs text-fg-muted">{t(hint)}</span></span>
            </label>
          ))}
        </div>

        <Card>
          <CardHeader><CardTitle className="flex items-center gap-2"><MapPin className="size-4" />{t("storeTitle")}</CardTitle><CardDescription>{t("storeHint")}</CardDescription></CardHeader>
          <CardContent className="space-y-3">
            <div className="flex flex-wrap gap-2">
              {locationPin && <Button type="button" variant="secondary" size="sm" onClick={() => { move(locationPin.lat, locationPin.lng); setFitKey((k) => k + 1); }}><MapPin />{t("useLocation", { name: locationPin.name })}</Button>}
              <Button type="button" variant="secondary" size="sm" onClick={locateMe}><LocateFixed />{t("useMyPosition")}</Button>
            </div>
            <div className="h-80 overflow-hidden rounded-2xl border border-border" data-testid="store-map">
              <LiveMap center={pin ?? locationPin ?? TUNIS} zoom={pin ? 15 : 12} pins={pins} circleKm={num(fees.max_km) || null} onPick={move} fitKey={fitKey} />
            </div>
            <p className="text-xs text-fg-muted" dir="ltr">{pin ? `${pin.lat.toFixed(5)}, ${pin.lng.toFixed(5)}` : t("noPin")}</p>
            <input type="hidden" name="store_lat" value={pin?.lat ?? ""} />
            <input type="hidden" name="store_lng" value={pin?.lng ?? ""} />
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle className="flex items-center gap-2"><Bike className="size-4" />{t("feesTitle")}</CardTitle><CardDescription>{t("feesHint")}</CardDescription></CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <Field label={t("baseFee")} htmlFor="base_fee"><Input id="base_fee" name="base_fee" inputMode="decimal" value={fees.base_fee} onChange={(e) => setFees({ ...fees, base_fee: e.target.value })} /></Field>
              <Field label={t("baseKm")} htmlFor="base_km"><Input id="base_km" name="base_km" inputMode="decimal" value={fees.base_km} onChange={(e) => setFees({ ...fees, base_km: e.target.value })} /></Field>
              <Field label={t("perKm")} htmlFor="per_km"><Input id="per_km" name="per_km" inputMode="decimal" value={fees.per_km} onChange={(e) => setFees({ ...fees, per_km: e.target.value })} /></Field>
              <Field label={t("maxKm")} htmlFor="max_km" hint={t("maxKmHint")}><Input id="max_km" name="max_km" inputMode="decimal" value={fees.max_km} onChange={(e) => setFees({ ...fees, max_km: e.target.value })} /></Field>
            </div>
            {filled
              ? <p className="rounded-xl bg-surface-muted p-3 text-sm" data-testid="fee-example">{t("example", { a: example(3), b: example(6), c: example(10) })}</p>
              : <p className="rounded-xl bg-warning-50 p-3 text-sm text-warning-700 dark:bg-warning-500/15 dark:text-warning-500" data-testid="fees-empty">{t("feesEmpty")}</p>}
            <p className="text-xs text-fg-muted">{t("roadHint")}</p>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label={t("minOrder")} htmlFor="min_order" optional={t("optional")}><Input id="min_order" name="min_order" inputMode="decimal" defaultValue={settings.min_order_millimes != null ? formatTnd(settings.min_order_millimes) : ""} /></Field>
              <Field label={t("phone")} htmlFor="contact_phone" hint={t("phoneHint")} optional={t("optional")}><Input id="contact_phone" name="contact_phone" type="tel" dir="ltr" defaultValue={settings.contact_phone ?? ""} /></Field>
            </div>
          </CardContent>
        </Card>
        <div className="flex justify-end"><SubmitButton>{t("save")}</SubmitButton></div>
      </ActionForm>

      <Drivers drivers={drivers} canTeam={canTeam} />
      <Card>
        <CardHeader><CardTitle>{t("moneyTitle")}</CardTitle></CardHeader>
        <CardContent><ul className="list-disc space-y-1.5 ps-5 text-sm text-fg-muted">{(["money1", "money2", "money3", "money4"] as const).map((k) => <li key={k}>{t(k)}</li>)}</ul></CardContent>
      </Card>
    </div>
  );
}

function Drivers({ drivers, canTeam }: { drivers: Driver[]; canTeam: boolean }) {
  const t = useTranslations("tableMenu.online");
  const [email, setEmail] = useState("");
  const [link, setLink] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const invite = () => start(async () => {
    const role = await driverRoleId();
    if (!role) { toast.error(t("inviteFailed")); return; }
    const fd = new FormData(); fd.set("email", email.trim()); fd.set("role_id", role);
    const r = await inviteMember(null, fd);
    if (r?.ok) { setLink(String(r.data?.link)); setEmail(""); toast.success(t("invited")); } else toast.error(t("inviteFailed"));
  });
  return (
    <Card>
      <CardHeader><CardTitle className="flex items-center gap-2"><Bike className="size-4" />{t("driversTitle")}</CardTitle><CardDescription>{t("driversHint")}</CardDescription></CardHeader>
      <CardContent className="space-y-3">
        {drivers.length ? (
          <ul className="divide-y divide-border rounded-2xl border border-border">
            {drivers.map((d) => <li key={d.user_id} className="flex items-center justify-between gap-3 px-4 py-3 text-sm"><span><span className="font-medium">{d.name}</span><span className="block text-xs text-fg-muted">{d.email}</span></span><span className="text-xs text-fg-muted">{t("activeOrders", { n: d.active_orders })}</span></li>)}
          </ul>
        ) : <p className="text-sm text-fg-muted">{t("noDrivers")}</p>}
        {canTeam && (
          <div className="space-y-2">
            <div className="flex gap-2">
              <Input type="email" placeholder={t("driverEmail")} value={email} onChange={(e) => setEmail(e.target.value)} />
              <Button type="button" disabled={pending || !email.includes("@")} onClick={invite}><UserPlus />{t("inviteDriver")}</Button>
            </div>
            {link && <div className="flex gap-2"><Input readOnly value={link} dir="ltr" className="font-mono text-xs" /><Button type="button" variant="secondary" onClick={() => navigator.clipboard.writeText(link).then(() => toast.success(t("copied")))}><Copy /></Button></div>}
            <p className="text-xs text-fg-muted">{t("inviteHint")}</p>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
