import { baseUrlForMerchant } from "@/lib/brand";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { ArrowLeft } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { requireMerchant } from "@/lib/auth/session";
import { can } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";
import { publicAssetUrl } from "@/lib/storage";
import { ARABIC_COUNTRIES, afficheOffer } from "@/lib/affiche/copy";
import { walletAvailability } from "@/lib/integrations";
import { enrollFront, enrollImageVersion } from "@/lib/wallet/enroll-pass";
import { FormAlert } from "@/components/forms/form-alert";
import { ProgramForm } from "../program-form";
import { STATUS_TONE } from "@/features/programs/constants";
import { CardDesigner } from "./card-designer";
import { SeasonPicker } from "./season-picker";
import { RewardsManager } from "./rewards-manager";
import { EnrollmentManager } from "./enrollment-manager";
import { ProgramStatusActions } from "./status-actions";

const TABS = ["design", "rewards", "enroll", "settings"] as const;

export default async function ProgramPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ tab?: string; wallet?: string }> }) {
  const { id } = await params;
  const tab = (TABS as readonly string[]).includes((await searchParams).tab ?? "") ? ((await searchParams).tab as (typeof TABS)[number]) : "design";
  const walletError = (await searchParams).wallet === "error"; // a Wallet pass could not be made (see /api/wallet/*/enroll)
  const { merchantId, membership, permissions } = await requireMerchant();
  const publicBase = await baseUrlForMerchant(merchantId);
  const t = await getTranslations("programs");
  const supabase = await createClient();
  const { data: program } = await supabase.from("loyalty_programs").select("*").eq("id", id).eq("merchant_id", merchantId).maybeSingle();
  if (!program) notFound();
  const manage = can(permissions, "programs.manage");

  const [{ data: design }, { data: rewards }, { data: links }, { data: place }] = await Promise.all([
    supabase.from("card_designs").select("*").eq("program_id", id).maybeSingle(),
    supabase.from("rewards").select("*").eq("program_id", id).order("cost"),
    supabase.from("enrollment_links").select("*").eq("program_id", id).order("created_at"),
    supabase.from("merchants").select("country, locale").eq("id", merchantId).maybeSingle(),
  ]);
  const offer = afficheOffer({ type: program.type, stampsRequired: program.stamps_required, rewardTitle: program.reward_title, rewards: rewards ?? [] });
  // the merchant's own Wallet pass (enrolment QR, no stamps): only while the programme runs, since its links work only then
  const wallets = tab === "enroll" && program.status === "active" ? await walletAvailability(merchantId) : null;
  const milestones = [...(rewards ?? []).filter((r) => r.is_milestone && r.is_active).map((r) => r.cost), program.stamps_required ?? 0];

  return (
    <div className="space-y-6">
      <div>
        <Link href="/dashboard/programs" className="mb-4 inline-flex items-center gap-1.5 text-sm font-medium text-fg-muted hover:text-fg"><ArrowLeft className="size-4 rtl:rotate-180" />{t("title")}</Link>
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex min-w-0 items-center gap-3">
            <h1 className="truncate text-2xl font-semibold tracking-[-0.03em] sm:text-[28px]">{program.name}</h1>
            <Badge tone={STATUS_TONE[program.status]} dot>{t(`status.${program.status}`)}</Badge>
          </div>
          {manage && <ProgramStatusActions programId={id} status={program.status} />}
        </div>
        <p className="mt-1 text-sm text-fg-muted">{t(`types.${program.type}`)}{program.description ? ` · ${program.description}` : ""}</p>
      </div>

      <nav className="-mx-4 flex gap-1 overflow-x-auto border-b border-border px-4 sm:mx-0 sm:px-0" aria-label="Sections">
        {TABS.map((k) => (
          <Link key={k} href={`?tab=${k}`} scroll={false} aria-current={tab === k ? "page" : undefined}
            className={cn("relative shrink-0 px-3 pb-3 pt-1 text-sm font-medium transition-colors", tab === k ? "text-fg" : "text-fg-muted hover:text-fg")}>
            {t(`tabs.${k}`)}
            {tab === k && <span className="absolute inset-x-2 -bottom-px h-0.5 rounded-full bg-ink-900" />}
          </Link>
        ))}
      </nav>

      <div className="animate-fade-in" key={tab}>
        {tab === "design" && (
          <div className="space-y-6">
          <CardDesigner programId={id} merchantId={merchantId} merchantName={membership.merchant.name} canEdit={manage}
            program={{ name: program.name, type: program.type, stamps_required: program.stamps_required, reward_title: program.reward_title }}
            design={design ?? null} milestones={milestones} />
          <SeasonPicker programId={id} canEdit={manage} locale={membership.merchant.locale} merchantName={membership.merchant.name}
            program={{ name: program.name, type: program.type, stamps_required: program.stamps_required, reward_title: program.reward_title }}
            design={design ? { logo_text: design.logo_text, logo_path: design.logo_path ?? membership.merchant.logo_path, stamp_icon: design.stamp_icon, stamp_image_path: design.stamp_image_path } : null}
            current={{ season_theme: design?.season_theme ?? null, season_starts: design?.season_starts ?? null, season_ends: design?.season_ends ?? null, season_message: design?.season_message ?? null }} />
          </div>
        )}
        {tab === "rewards" && <RewardsManager programId={id} type={program.type} rewards={rewards ?? []} canEdit={can(permissions, "rewards.manage")} />}
        {tab === "enroll" && walletError && <FormAlert className="mb-4">{t("enroll.passError")}</FormAlert>}
        {tab === "enroll" && (
          <EnrollmentManager programId={id} appUrl={publicBase} links={links ?? []} canEdit={manage} merchantName={membership.merchant.name}
            // the counter poster takes everything from the programme and its card: each business gets its own, nothing to fill in
            affiche={{
              cardName: design?.logo_text || membership.merchant.name, type: program.type, stampsRequired: program.stamps_required,
              offer,
              colors: { bg: design?.background_color, fg: design?.foreground_color, label: design?.label_color, accent: design?.accent_color },
              stampIcon: design?.stamp_icon ?? "coffee", glow: !!design?.background_glow, milestones,
              logoUrl: publicAssetUrl(design?.logo_path ?? membership.merchant.logo_path), stripUrl: publicAssetUrl(design?.strip_path), stampImageUrl: publicAssetUrl(design?.stamp_image_path),
              progress: design?.progress_style ? { style: design.progress_style, colors: design.progress_colors } : null,
              arabic: ARABIC_COUNTRIES.has((place?.country ?? "").toUpperCase()),
            }}
            enrollPass={wallets && {
              wallets, front: enrollFront(place?.locale ?? "fr", program.type, offer), cardName: design?.logo_text || membership.merchant.name,
              stripVersion: enrollImageVersion(design ?? null, place?.locale ?? "fr"),
              logoUrl: publicAssetUrl(design?.logo_path ?? membership.merchant.logo_path),
              colors: { bg: design?.background_color ?? "#101828", fg: design?.foreground_color ?? "#FFFFFF", label: design?.label_color ?? "#C6F36B" },
            }} />
        )}
        {tab === "settings" && (manage ? <ProgramForm merchantName={membership.merchant.name} program={program} /> : null)}
      </div>
    </div>
  );
}
