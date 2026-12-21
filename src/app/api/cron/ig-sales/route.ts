import { NextResponse, type NextRequest } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { serverEnv } from "@/lib/env.server";
import { RUN_BUDGET_MS, pollIgSales } from "@/lib/ig-sales/server";
import { runAdminRequests } from "@/lib/ig-sales/connect";
import { runIgPublisher } from "@/lib/ig-sales/publish";
import { runIgComments } from "@/lib/ig-sales/comments";
import { runConcierge } from "@/lib/account-setup/server";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** The scheduled Reels go first in each run, within this part of it. */
const PUBLISH_BUDGET_MS = 20_000;

function authorized(req: NextRequest) {
  const given = Buffer.from(req.headers.get("authorization")?.replace(/^Bearer /, "") ?? "");
  const expected = Buffer.from(serverEnv().CRON_SECRET);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

/**
 * First the Reels queued in ig_publish_queue whose slot has come (published on VAYRO's account, ~20 s at most).
 * Then the مساعد المبيعات poller: reads VAYRO's Instagram DMs and writes the replies (sent by themselves in mode 'auto'),
 * then «تجهيز الحساب» (the concierge) works in the time that is left: queues set-ups for the designer, checks the
 * designs, and, only while concierge_auto is on, applies them to brand-new accounts and follows up.
 * Invoked every 2 minutes by pg_cron + pg_net (job `vayro-ig-sales`, while the assistant is on or a reel is due / being
 * published, and the token is saved). The poller and the concierge keep their own switch.
 */
async function run(req: NextRequest) {
  if (!authorized(req)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const started = Date.now();
  // a slot never waits behind the reads; the time it takes comes out of the poller's budget, not on top of it
  const publish = await runIgPublisher(started + PUBLISH_BUDGET_MS).catch(() => ({ ok: false, skipped: "error" }));
  // admin requests written in the database (subscribe, retry a draft, diagnosis) run instead of this read
  if (await runAdminRequests(new URL(req.url).origin).catch(() => false)) return NextResponse.json({ ok: true, diagnosis: true, publish });
  const poll = await pollIgSales(started + RUN_BUDGET_MS).catch(() => ({ ok: false, skipped: "error" }));
  // comment replies on VAYRO's posts (their own switch): at most one answer per run, paced
  const comments = await runIgComments(started + 50_000).catch(() => ({ ok: false, skipped: "error" }));
  const concierge = await runConcierge(started + 52_000).catch(() => ({ skipped: "error" }));
  return NextResponse.json({ ...poll, publish, comments, concierge });
}

export const POST = run;
export const GET = run;
