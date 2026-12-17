import { NextResponse, type NextRequest } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { serverEnv } from "@/lib/env.server";
import { pollAssistantChannels, runAssistantPollRequests } from "@/lib/assistant/poll";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

function authorized(req: NextRequest) {
  const given = Buffer.from(req.headers.get("authorization")?.replace(/^Bearer /, "") ?? "");
  const expected = Buffer.from(serverEnv().CRON_SECRET);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

/**
 * Assistant poller: reads the merchants' Facebook / Instagram DMs through Meta's Conversations API (fallback while the
 * Meta app's webhooks only reach people with a role on the app) and lets the assistant answer them.
 * Invoked every 2 minutes by pg_cron + pg_net (job `vayro-assistant-poll`, only while switched on or a diagnosis is asked).
 */
async function run(req: NextRequest) {
  if (!authorized(req)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  // a diagnosis requested in the database runs instead of this poll (the next poll comes 2 minutes later)
  if (await runAssistantPollRequests().catch(() => false)) return NextResponse.json({ ok: true, diagnosis: true });
  return NextResponse.json(await pollAssistantChannels());
}

export const POST = run;
export const GET = run;
