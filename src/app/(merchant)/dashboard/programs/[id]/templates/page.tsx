import Link from "next/link";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { ArrowLeft } from "lucide-react";
import { TemplateGallery } from "@/components/loyalty/template-gallery";
import { requireMerchant } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { FIELD_FOR_INDUSTRY } from "@/lib/card-templates/catalog";
import { backToClassicStamps } from "@/features/card-templates/actions";

/** Restyle an existing card with a ready-made template (colours + progress drawing; rules and reward stay). */
export default async function ProgramTemplatesPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { merchantId, membership } = await requireMerchant("programs.manage");
  const t = await getTranslations("templates");
  const supabase = await createClient();
  const [{ data: program }, { data: design }, { data: m }] = await Promise.all([
    supabase.from("loyalty_programs").select("id, name, type").eq("id", id).eq("merchant_id", merchantId).maybeSingle(),
    supabase.from("card_designs").select("template_id, progress_style, logo_text").eq("program_id", id).maybeSingle(),
    supabase.from("merchants").select("industry").eq("id", merchantId).maybeSingle(),
  ]);
  if (!program || program.type === "points") notFound();
  const field = design?.template_id?.split("-")[0] || FIELD_FOR_INDUSTRY[m?.industry ?? ""] || "autre";
  return (
    <div>
      <Link href={`/dashboard/programs/${id}`} className="inline-flex items-center gap-1.5 text-sm text-fg-muted hover:text-fg"><ArrowLeft className="size-4 rtl:rotate-180" />{program.name}</Link>
      <h1 className="mt-3 text-2xl font-semibold tracking-[-0.02em]">{t("title")}</h1>
      <p className="mb-6 mt-1 max-w-xl text-sm text-fg-muted">{t("restyle")}</p>
      <TemplateGallery merchantName={design?.logo_text || membership.merchant.name} initialField={field} programId={id} currentTemplate={design?.template_id}
        footer={design?.progress_style ? <form action={backToClassicStamps.bind(null, id)}><button className="text-xs text-fg-muted underline underline-offset-2">{t("classic")}</button></form> : null} />
    </div>
  );
}
