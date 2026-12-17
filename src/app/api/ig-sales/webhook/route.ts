import { timingSafeEqual } from "node:crypto";
import { after, NextResponse } from "next/server";
import { verifyMetaSignature } from "@/lib/meta/webhook";
import { claimWebhookPoll, igConnection } from "@/lib/ig-sales/connect";
import { pollIgSales } from "@/lib/ig-sales/server";
import { WEBHOOK_POLL_GAP_MS, igWebhookEvents } from "@/lib/ig-sales/webhook";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const same = (a: string, b: string) => { const x = Buffer.from(a), y = Buffer.from(b); return x.length === y.length && timingSafeEqual(x, y); };

/** Meta checks the address once with our verify token (Integrations → إنستغرام VAYRO). */
export async function GET(req: Request) {
  const u = new URL(req.url);
  const c = await igConnection();
  if (c?.verifyToken && u.searchParams.get("hub.mode") === "subscribe" && same(u.searchParams.get("hub.verify_token") ?? "", c.verifyToken)) {
    await log("info", "Webhook address verified by Meta");
    return new NextResponse(u.searchParams.get("hub.challenge") ?? "", { status: 200, headers: { "Content-Type": "text/plain" } });
  }
  return new NextResponse("forbidden", { status: 403 });
}

/**
 * Messages of VAYRO's own Instagram, signed with the «Vayro studio» app secret. Answers 200 at once, then reads the
 * conversations right away through the same code as the 2-minute cron (which stays as the fallback).
 */
export async function POST(req: Request) {
  const raw = await req.text();
  const c = await igConnection();
  if (!c?.appSecret) {
    // nothing can be trusted without the secret: acknowledge (so Meta keeps delivering) and act on nothing; the cron reads anyway
    await log("warn", "Webhook delivery ignored: no App Secret saved in Integrations");
    return NextResponse.json({ ok: true, ignored: true });
  }
  if (!verifyMetaSignature(raw, req.headers.get("x-hub-signature-256"), c.appSecret)) {
    await log("warn", "Webhook refused: invalid signature (check the App Secret in Integrations)");
    return new NextResponse("invalid signature", { status: 401 });
  }
  let body: unknown;
  try { body = JSON.parse(raw); } catch { return new NextResponse("bad json", { status: 400 }); }
  const { object, events, foreign } = igWebhookEvents(body, c.igUserId);
  await log(events ? "info" : "warn", `Webhook ${object}: ${events} messaging event(s)${foreign ? `, ${foreign} for another account` : ""}`);
  if (events) {
    await createAdminClient().from("ig_sales_settings").update({ last_webhook_at: new Date().toISOString() }).eq("id", true);
    after(async () => {
      try {
        // a burst of events starts one read; an event that lands just after a read began gets its own, a moment later
        if (!(await claimWebhookPoll())) {
          await new Promise((r) => setTimeout(r, WEBHOOK_POLL_GAP_MS + 500));
          if (!(await claimWebhookPoll())) return;
        }
        await pollIgSales();
      } catch (e) {
        console.error("ig-sales webhook read failed", e instanceof Error ? e.message : "error");
      }
    });
  }
  return NextResponse.json({ ok: true });
}

async function log(level: "info" | "warn", message: string) {
  await createAdminClient().from("system_logs").insert({ level, source: "ig_sales.webhook", message, context: {} }).then(() => undefined, () => undefined);
}
