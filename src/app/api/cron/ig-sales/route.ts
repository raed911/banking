import { NextResponse, type NextRequest } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { serverEnv } from "@/lib/env.server";
import { pollIgSales } from "@/lib/ig-sales/server";
import { runAdminRequests } from "@/lib/ig-sales/connect";
import { runConcierge } from "@/lib/account-setup/server";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

function authorized(req: NextRequest) {
  const given = Buffer.from(req.headers.get("authorization")?.replace(/^Bearer /, "") ?? "");
  const expected = Buffer.from(serverEnv().CRON_SECRET);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

/**
 * مساعد المبيعات poller: reads VAYRO's Instagram DMs and writes the replies (sent by themselves in mode 'auto'),
 * then «تجهيز الحساب» (the concierge) works in the time that is left: queues set-ups for the designer, checks the
 * designs, and, only while concierge_auto is on, applies them to brand-new accounts and follows up.
 * Invoked every 2 minutes by pg_cron + pg_net (job `vayro-ig-sales`, only while enabled and configured).
 */
async function run(req: NextRequest) {
  if (!authorized(req)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const started = Date.now();
  // admin requests written in the database (subscribe, retry a draft, diagnosis) run instead of this read
  if (await runAdminRequests(new URL(req.url).origin).catch(() => false)) return NextResponse.json({ ok: true, diagnosis: true });
  const poll = await pollIgSales().catch(() => ({ ok: false, skipped: "error" }));
  const concierge = await runConcierge(started + 52_000).catch(() => ({ skipped: "error" }));
  return NextResponse.json({ ...poll, concierge });
}

export const POST = run;
export const GET = run;
