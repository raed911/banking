import { NextResponse, type NextRequest } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { serverEnv } from "@/lib/env.server";
import { pollIgSales } from "@/lib/ig-sales/server";
import { runRequestedDiagnosis } from "@/lib/ig-sales/connect";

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
  // a diagnosis asked for in the database runs instead of this read (the next read comes 2 minutes later)
  if (await runRequestedDiagnosis(new URL(req.url).origin).catch(() => false)) return NextResponse.json({ ok: true, diagnosis: true });
  return NextResponse.json(await pollIgSales());
}

export const POST = run;
export const GET = run;
