import { NextResponse, type NextRequest } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { serverEnv } from "@/lib/env.server";
import { pollIgSales } from "@/lib/ig-sales/server";
import { runAdminRequests } from "@/lib/ig-sales/connect";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

function authorized(req: NextRequest) {
  const given = Buffer.from(req.headers.get("authorization")?.replace(/^Bearer /, "") ?? "");
  const expected = Buffer.from(serverEnv().CRON_SECRET);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

/**
 * مساعد المبيعات poller: reads VAYRO's Instagram DMs and writes draft replies (trial mode: nothing is sent).
 * Invoked every 2 minutes by pg_cron + pg_net (job `vayro-ig-sales`, only while enabled and configured).
 */
async function run(req: NextRequest) {
  if (!authorized(req)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  // admin requests written in the database (subscribe, retry a draft, diagnosis) run instead of this read
  if (await runAdminRequests(new URL(req.url).origin).catch(() => false)) return NextResponse.json({ ok: true, diagnosis: true });
  return NextResponse.json(await pollIgSales());
}

export const POST = run;
export const GET = run;
