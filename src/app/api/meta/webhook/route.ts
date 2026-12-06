import { after, NextResponse } from "next/server";
import { metaCreds } from "@/lib/meta/graph";
import { parseMetaWebhook, verifyMetaSignature } from "@/lib/meta/webhook";
import { respondToConversation, storeInbound } from "@/lib/assistant/respond";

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
  if (!creds || !verifyMetaSignature(raw, req.headers.get("x-hub-signature-256"), creds.appSecret)) return new NextResponse("invalid signature", { status: 401 });
  let body: unknown;
  try { body = JSON.parse(raw); } catch { return new NextResponse("bad json", { status: 400 }); }
  const toAnswer = new Set<string>();
  for (const ev of parseMetaWebhook(body)) {
    try {
      const id = await storeInbound(ev, creds);
      if (id) toAnswer.add(id);
    } catch (e) {
      console.error("meta webhook store failed", e instanceof Error ? e.message : e);
    }
  }
  if (toAnswer.size) {
    after(async () => {
      for (const id of toAnswer) {
        try { await respondToConversation(id, { debounceMs: 4000 }); } catch (e) { console.error("assistant reply failed", e instanceof Error ? e.message : e); }
      }
    });
  }
  return NextResponse.json({ ok: true });
}
