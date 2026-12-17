import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { fromHeader, isTestAddress, resendCreds, sendOne } from "./resend";
import { escapeHtml, renderBrandedEmail } from "./template";
import { renderGiftEmail } from "./gift-email";
import { renderCardLinkEmail } from "./card-link-email";
import { resolveGiftDesign } from "@/lib/wallet/gift-pass";
import { unsubscribeToken } from "./unsubscribe";
import { programJoinCode, referralUrl } from "@/lib/loyalty/referral";
import { baseUrlForMerchant } from "@/lib/brand";

/**
 * Automatic emails (queued by database triggers, sent by the job worker).
 * When Resend is not connected they are skipped (not retried forever): nothing is lost for the customer, who has the card link anyway.
 */
type L = "fr" | "ar" | "en";
const lang = (l: string | null | undefined): L => (l === "ar" || l === "en" ? l : "fr");
const app = () => process.env.NEXT_PUBLIC_APP_URL ?? "https://vayro-app.vercel.app";
const logo = (path: string | null | undefined) => (path ? `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/brand-assets/${path}` : null);
const T = {
  welcomeTitle: { fr: "Bienvenue chez {m}, {p} !", ar: "أهلاً بك في {m}، {p}!", en: "Welcome to {m}, {p}!" },
  welcomeCard: { fr: "Votre carte de fidélité « {prog} » est prête. Présentez-la à chaque passage pour cumuler vos avantages.", ar: "بطاقة الولاء «{prog}» جاهزة. أظهرها في كل زيارة لتجمع مزاياك.", en: "Your \"{prog}\" loyalty card is ready. Show it at every visit to collect your rewards." },
  welcomeGoal: { fr: "{n} tampons = {r}.", ar: "{n} أختام = {r}.", en: "{n} stamps = {r}." },
  welcomeWallet: { fr: "Ajoutez-la à Apple Wallet ou Google Wallet depuis la page de votre carte : elle sera toujours sur votre téléphone.", ar: "أضفها إلى Apple Wallet أو Google Wallet من صفحة بطاقتك لتبقى دائمًا على هاتفك.", en: "Add it to Apple Wallet or Google Wallet from your card page: it will always be on your phone." },
  invitedBy: { fr: "Merci d'avoir été invité(e) par {f} : après votre première visite, vous recevez chacun {n} tampon(s) en cadeau.", ar: "شكرًا لأن {f} دعاك: بعد زيارتك الأولى يحصل كل منكما على {n} ختم هدية.", en: "Thanks for being invited by {f}: after your first visit, you each get {n} bonus stamp(s)." },
  inviteTitle: { fr: "Invitez vos amis", ar: "ادعُ أصدقاءك", en: "Invite your friends" },
  inviteBody: { fr: "Partagez votre lien : quand un ami vient pour la première fois, vous recevez chacun {n} tampon(s).", ar: "شارك رابطك: عندما يزورنا صديق لأول مرة، يحصل كل منكما على {n} ختم.", en: "Share your link: when a friend visits for the first time, you each get {n} stamp(s)." },
  openCard: { fr: "Ouvrir ma carte", ar: "فتح بطاقتي", en: "Open my card" },
  footerCustomer: { fr: "Vous recevez cet e-mail car vous avez rejoint le programme de fidélité de {m}.", ar: "تصلك هذه الرسالة لأنك انضممت إلى برنامج ولاء {m}.", en: "You get this email because you joined {m}'s loyalty program." },
  refTitle: { fr: "Merci {p} ! Votre ami(e) est venu(e) 🎉", ar: "شكرًا {p}! صديقك زارنا 🎉", en: "Thank you {p}! Your friend came by 🎉" },
  refBody: { fr: "{f} a fait sa première visite chez {m} grâce à vous. {n} tampon(s) ont été ajoutés à votre carte.", ar: "قام {f} بزيارته الأولى إلى {m} بفضلك. تمت إضافة {n} ختم إلى بطاقتك.", en: "{f} made their first visit to {m} thanks to you. {n} stamp(s) were added to your card." },
  refMore: { fr: "Continuez à partager votre lien : chaque nouvel ami vous rapporte des tampons.", ar: "واصل مشاركة رابطك: كل صديق جديد يمنحك أختامًا.", en: "Keep sharing your link: every new friend earns you stamps." },
} as const;
const fill = (s: string, v: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (_, k) => String(v[k] ?? ""));

async function deliver(to: string, subject: string, html: string, text: string, fromName: string, replyTo?: string | null, unsubscribeUrl?: string | null) {
  if (isTestAddress(to)) return { ok: true as const, skipped: "test_address" };
  const creds = await resendCreds();
  if (!creds) return { ok: true as const, skipped: "email_channel_not_connected" };
  const r = await sendOne(creds, {
    from: fromHeader(fromName, creds.fromEmail), to: [to], subject: subject.slice(0, 150), html, text,
    ...(replyTo ? { reply_to: replyTo } : {}),
    ...(unsubscribeUrl ? { headers: { "List-Unsubscribe": `<${unsubscribeUrl.replace("/u/", "/api/email/unsubscribe/")}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" } } : {}),
  });
  if (!r.ok) throw new Error(`email_failed: ${r.error}`);
  return { ok: true as const };
}

/** Welcome email with the card link (and the referral invitation when the program has one). */
export async function sendWelcomeEmail(cardId: string) {
  const db = createAdminClient();
  const { data: card } = await db.from("loyalty_cards").select("id, merchant_id, public_token, referral_code, program_id, customer_id, customer:customers(first_name, email, email_unsubscribed_at), program:loyalty_programs(name, type, stamps_required, reward_title, referral_enabled, referral_reward), merchant:merchants(name, email, locale, logo_path, brand_color)").eq("id", cardId).maybeSingle();
  const cust = card?.customer;
  if (!card || !cust?.email || cust.email_unsubscribed_at || !card.merchant || !card.program) return { ok: true as const, skipped: "no_email" };
  const m = card.merchant, p = card.program, l = lang(m.locale);
  const { data: ref } = await db.from("referrals").select("referrer:customers!referrals_referrer_customer_id_fkey(first_name)").eq("referred_card_id", card.id).maybeSingle();
  const reward = p.referral_reward ?? 1;
  const code = p.referral_enabled ? await programJoinCode(card.program_id) : null;
  const base = await baseUrlForMerchant(card.merchant_id);
  const invite = code ? referralUrl(code, card.referral_code, base) : null;
  const paragraphs = [
    fill(T.welcomeCard[l], { prog: p.name }),
    ...(p.type !== "points" && p.stamps_required && p.reward_title ? [fill(T.welcomeGoal[l], { n: p.stamps_required, r: p.reward_title })] : []),
    ...(ref?.referrer?.first_name ? [fill(T.invitedBy[l], { f: ref.referrer.first_name, n: reward })] : []),
    T.welcomeWallet[l],
  ];
  const extraHtml = invite ? `<table role="presentation" width="100%" style="margin:4px 0 18px"><tr><td style="background:#f9fafb;border-radius:14px;padding:16px"><div style="font-weight:700;font-size:16px;color:#111827;margin-bottom:6px">🎁 ${escapeHtml(T.inviteTitle[l])}</div><div style="font-size:14px;color:#374151;line-height:1.5">${escapeHtml(fill(T.inviteBody[l], { n: reward }))}</div><div style="margin-top:8px;font-size:14px"><a href="${escapeHtml(invite)}" style="color:#111827;word-break:break-all">${escapeHtml(invite)}</a></div></td></tr></table>` : undefined;
  const unsub = `${base}/u/${unsubscribeToken(card.customer_id)}`;
  const title = fill(T.welcomeTitle[l], { m: m.name, p: cust.first_name ?? "" });
  const { html, text } = renderBrandedEmail({
    locale: l, headerName: m.name, logoUrl: logo(m.logo_path), color: m.brand_color, title, paragraphs,
    extraHtml, extraText: invite ? `${T.inviteTitle[l]} : ${invite}` : undefined,
    cta: { label: T.openCard[l], url: `${base}/c/${card.public_token}` }, footer: fill(T.footerCustomer[l], { m: m.name }), unsubscribeUrl: unsub,
  });
  return deliver(cust.email, title, html, text, m.name, m.email, unsub);
}

/**
 * Sends the card link to the email stored on the customer record (never to another address): asked by the customer from the
 * sign-up page when already enrolled, or by the merchant from the dashboard. Transactional (requested), so it is sent even
 * when the customer unsubscribed from marketing emails; callers rate-limit it.
 */
export async function sendCardLinkEmail(cardId: string) {
  const { data: card } = await createAdminClient().from("loyalty_cards")
    .select("id, merchant_id, public_token, status, customer:customers(first_name, email, locale, deleted_at), program:loyalty_programs(name), merchant:merchants(name, email, locale, logo_path, brand_color, status)")
    .eq("id", cardId).maybeSingle();
  const cust = card?.customer;
  if (!card || card.status === "archived" || !cust?.email || cust.deleted_at || !card.merchant || card.merchant.status !== "active" || !card.program) return { ok: true as const, skipped: "no_email" };
  const m = card.merchant;
  const base = await baseUrlForMerchant(card.merchant_id);
  const { subject, html, text } = renderCardLinkEmail({
    locale: cust.locale ?? m.locale, merchantName: m.name, programName: card.program.name, firstName: cust.first_name,
    logoUrl: logo(m.logo_path), color: m.brand_color, url: `${base}/c/${card.public_token}`,
  });
  return deliver(cust.email, subject, html, text, m.name, m.email, null);
}

/** Tells the referrer that their friend came and how many stamps they earned. */
export async function sendReferralRewardEmail(referralId: string) {
  const db = createAdminClient();
  const { data: r } = await db.from("referrals").select("reward, merchant_id, referrer_card_id, referrer_customer_id, referrer:customers!referrals_referrer_customer_id_fkey(first_name, email, email_unsubscribed_at), referred:customers!referrals_referred_customer_id_fkey(first_name), merchant:merchants(name, email, locale, logo_path, brand_color)").eq("id", referralId).maybeSingle();
  const who = r?.referrer;
  if (!r || !who?.email || who.email_unsubscribed_at || !r.merchant) return { ok: true as const, skipped: "no_email" };
  const { data: card } = await db.from("loyalty_cards").select("public_token").eq("id", r.referrer_card_id).maybeSingle();
  const m = r.merchant, l = lang(m.locale);
  const title = fill(T.refTitle[l], { p: who.first_name ?? "" });
  const base = await baseUrlForMerchant(r.merchant_id);
  const unsub = `${base}/u/${unsubscribeToken(r.referrer_customer_id)}`;
  const { html, text } = renderBrandedEmail({
    locale: l, headerName: m.name, logoUrl: logo(m.logo_path), color: m.brand_color, title,
    paragraphs: [fill(T.refBody[l], { f: r.referred?.first_name ?? "", m: m.name, n: r.reward ?? 1 }), T.refMore[l]],
    cta: card ? { label: T.openCard[l], url: `${base}/c/${card.public_token}` } : null, footer: fill(T.footerCustomer[l], { m: m.name }), unsubscribeUrl: unsub,
  });
  return deliver(who.email, title, html, text, m.name, m.email, unsub);
}

/** Delivers a carte cadeau to the person who receives it (link to activate it). The outcome is kept on the card for the dashboard. */
export async function sendGiftCardEmail(giftId: string) {
  const db = createAdminClient();
  const { data: g } = await db.from("gift_cards")
    .select("id, merchant_id, public_token, status, title, amount_millimes, message, sender_name, recipient_name, recipient_email, expires_at, merchant:merchants!inner(name, email, locale, timezone, logo_path, brand_color, status)")
    .eq("id", giftId).maybeSingle();
  if (!g || !["sent", "claimed"].includes(g.status) || g.merchant.status !== "active") return { ok: true as const, skipped: "not_active" };
  const m = g.merchant;
  const { data: prog } = await db.from("loyalty_programs").select("id").eq("merchant_id", g.merchant_id).eq("status", "active").order("created_at").limit(1).maybeSingle();
  const { data: d } = prog ? await db.from("card_designs").select("background_color, foreground_color, label_color, accent_color, logo_text, logo_path").eq("program_id", prog.id).maybeSingle() : { data: null };
  const design = resolveGiftDesign(d, m);
  const base = await baseUrlForMerchant(g.merchant_id);
  const { subject, html, text } = renderGiftEmail({
    locale: m.locale, timezone: m.timezone, merchantName: m.name, logoUrl: logo(design.logo_path), color: m.brand_color ?? design.background_color,
    cardColor: design.background_color, cardText: design.foreground_color, title: g.title, amount_millimes: g.amount_millimes, message: g.message,
    sender_name: g.sender_name, recipient_name: g.recipient_name, expires_at: g.expires_at, url: `${base}/g/${g.public_token}`,
  });
  try {
    const r = await deliver(g.recipient_email, subject, html, text, m.name, m.email, null);
    await db.from("gift_cards").update(r.skipped ? { email_error: r.skipped } : { email_sent_at: new Date().toISOString(), email_error: null }).eq("id", g.id);
    return r;
  } catch (e) {
    await db.from("gift_cards").update({ email_error: (e instanceof Error ? e.message : "email_failed").slice(0, 200) }).eq("id", g.id);
    throw e;
  }
}

/** Invoice email to the merchant after a payment is recorded (link to the printable invoice in the dashboard). */
export async function sendInvoiceEmail(paymentId: string) {
  const db = createAdminClient();
  const { data: pay } = await db.from("payments").select("id, amount_millimes, method, reference, received_at, merchant_id, invoice:invoices(id, number, total_millimes, subtotal_millimes, tax_millimes, period_start, period_end, line_items), merchant:merchants(name, email, locale)").eq("id", paymentId).maybeSingle();
  if (!pay?.invoice || !pay.merchant) return { ok: true as const, skipped: "no_invoice" };
  let to = pay.merchant.email as string | null;
  if (!to) {
    const { data: owner } = await db.from("merchant_members").select("user_id, role:roles!inner(key)").eq("merchant_id", pay.merchant_id).eq("role.key", "owner").eq("is_support", false).limit(1).maybeSingle();
    if (owner) to = (await db.auth.admin.getUserById(owner.user_id)).data.user?.email ?? null;
  }
  if (!to) return { ok: true as const, skipped: "no_email" };
  const l = lang(pay.merchant.locale);
  const inv = pay.invoice;
  const tnd = (v: number) => `${(v / 1000).toFixed(3)} TND`;
  const d = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString(l === "ar" ? "ar-TN" : l === "en" ? "en-GB" : "fr-FR", { timeZone: "Africa/Tunis" }) : "");
  const L = {
    title: { fr: "Votre facture {n}", ar: "فاتورتك {n}", en: "Your invoice {n}" },
    body: { fr: "Merci {m} ! Nous avons bien reçu votre paiement de {a}. Votre abonnement VAYRO est actif.", ar: "شكرًا {m}! استلمنا دفعتك بقيمة {a}. اشتراكك في VAYRO فعّال.", en: "Thank you {m}! We received your payment of {a}. Your VAYRO subscription is active." },
    period: { fr: "Période : du {s} au {e}", ar: "الفترة: من {s} إلى {e}", en: "Period: {s} to {e}" },
    total: { fr: "Total payé", ar: "المجموع المدفوع", en: "Total paid" },
    open: { fr: "Voir et imprimer la facture", ar: "عرض الفاتورة وطباعتها", en: "View and print the invoice" },
    footer: { fr: "VAYRO · vayrocard.company — facture émise suite à votre paiement.", ar: "VAYRO · vayrocard.company — فاتورة صادرة بعد دفعتك.", en: "VAYRO · vayrocard.company — invoice issued after your payment." },
  };
  const title = fill(L.title[l], { n: inv.number });
  const rows = `<table role="presentation" width="100%" style="margin:4px 0 18px;border-collapse:collapse;font-size:14px;color:#111827">
<tr><td style="padding:8px 0;border-bottom:1px solid #e5e7eb">N°</td><td style="padding:8px 0;border-bottom:1px solid #e5e7eb;text-align:end;font-family:monospace">${escapeHtml(inv.number)}</td></tr>
${inv.period_start && inv.period_end ? `<tr><td colspan="2" style="padding:8px 0;border-bottom:1px solid #e5e7eb">${escapeHtml(fill(L.period[l], { s: d(inv.period_start), e: d(inv.period_end) }))}</td></tr>` : ""}
<tr><td style="padding:10px 0;font-weight:700">${L.total[l]}</td><td style="padding:10px 0;text-align:end;font-weight:700">${tnd(inv.total_millimes)}</td></tr></table>`;
  const { html, text } = renderBrandedEmail({
    locale: l, headerName: "VAYRO", logoUrl: null, color: "#101828", title, paragraphs: [fill(L.body[l], { m: pay.merchant.name, a: tnd(pay.amount_millimes) })],
    extraHtml: rows, extraText: `${inv.number} · ${L.total[l]} ${tnd(inv.total_millimes)}`,
    cta: { label: L.open[l], url: `${app()}/dashboard/billing/invoices/${inv.id}` }, footer: L.footer[l],
  });
  return deliver(to, title, html, text, "VAYRO", null, null);
}

/** Tells the partner's people that VAYRO opened their console (they are always informed). */
export async function sendPartnerNotice(partnerId: string, kind: string) {
  const db = createAdminClient();
  const { data: p } = await db.from("partners").select("name, domain, support_email").eq("id", partnerId).maybeSingle();
  if (!p) return { ok: true as const, skipped: "no_partner" };
  const { data: members } = await db.from("partner_members").select("user_id").eq("partner_id", partnerId);
  const emails = new Set<string>();
  for (const m of members ?? []) { const e = (await db.auth.admin.getUserById(m.user_id)).data.user?.email; if (e) emails.add(e); }
  if (!emails.size && p.support_email) emails.add(p.support_email);
  const url = `${p.domain ? `https://${p.domain}` : app()}/partner`;
  const title = kind === "admin_access" ? "L'équipe VAYRO a ouvert votre espace partenaire" : "Message de VAYRO";
  const { html, text } = renderBrandedEmail({
    locale: "fr", headerName: "VAYRO", logoUrl: null, color: "#101828", title,
    paragraphs: [`Bonjour ${p.name},`, "Un membre de l'équipe VAYRO vient d'ouvrir votre espace partenaire (assistance ou vérification). Toutes les actions sont enregistrées."],
    cta: { label: "Ouvrir mon espace", url }, footer: "VAYRO · vayrocard.company",
  });
  for (const to of emails) await deliver(to, title, html, text, "VAYRO", null, null);
  return { ok: true as const };
}
