import { after, NextResponse } from "next/server";
import { metaCreds } from "@/lib/meta/graph";
import { parseMetaWebhook, verifyMetaSignature } from "@/lib/meta/webhook";
import { respondToConversation, storeInbound } from "@/lib/assistant/respond";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Meta checks the webhook once with our verify token. */
export async function GET(req: Request) {
  const u = new URL(req.url);
  const creds = await metaCreds();
  if (creds?.verifyToken && u.searchParams.get("hub.mode") === "subscribe" && u.searchParams.get("hub.verify_token") === creds.verifyToken) {
    return new NextResponse(u.searchParams.get("hub.challenge") ?? "", { status: 200, headers: { "Content-Type": "text/plain" } });
  }
  return new NextResponse("forbidden", { status: 403 });
}

/** Messenger / Instagram messages. Answer 200 at once; the assistant replies after the response. */
export async function POST(req: Request) {
  const raw = await req.text();
  const creds = await metaCreds();
  if (!creds || !verifyMetaSignature(raw, req.headers.get("x-hub-signature-256"), creds.appSecret)) {
    await log("warn", "Webhook refused: invalid signature (check the App Secret in Integrations)", {});
    return new NextResponse("invalid signature", { status: 401 });
  }
  let body: unknown;
  try { body = JSON.parse(raw); } catch { return new NextResponse("bad json", { status: 400 }); }
  const toAnswer = new Set<string>();
  const events = parseMetaWebhook(body);
  const unknown = new Set<string>();
  for (const ev of events) {
    try {
      const id = await storeInbound(ev, creds);
      if (id) toAnswer.add(id);
      else if (!ev.echo) unknown.add(`${ev.platform}:${ev.accountId}`);
    } catch (e) {
      console.error("meta webhook store failed", e instanceof Error ? e.message : e);
    }
  }
  // a trace of every delivery, to tell "Meta sent nothing" from "sent but not matched"
  const obj = (body as { object?: string } | null)?.object ?? "?";
  await log(unknown.size ? "warn" : "info", `Webhook ${obj}: ${events.length} message(s), ${toAnswer.size} stored`, unknown.size ? { unmatched: [...unknown].slice(0, 5) } : {});
  if (toAnswer.size) {
    after(async () => {
      for (const id of toAnswer) {
        try { await respondToConversation(id, { debounceMs: 4000 }); } catch (e) { console.error("assistant reply failed", e instanceof Error ? e.message : e); }
      }
    });
  }
  return NextResponse.json({ ok: true });
}

async function log(level: "info" | "warn", message: string, context: { unmatched?: string[] }) {
  await createAdminClient().from("system_logs").insert({ level, source: "meta.webhook", message, context }).then(() => undefined, () => undefined);
}
