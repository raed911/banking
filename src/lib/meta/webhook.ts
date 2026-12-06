import { createHmac, timingSafeEqual } from "node:crypto";

/** Meta signs every webhook body with the app secret: X-Hub-Signature-256: sha256=<hex>. */
export function verifyMetaSignature(rawBody: string, header: string | null, appSecret: string) {
  if (!header?.startsWith("sha256=")) return false;
  const expected = Buffer.from(createHmac("sha256", appSecret).update(rawBody, "utf8").digest("hex"));
  const got = Buffer.from(header.slice(7));
  return got.length === expected.length && timingSafeEqual(got, expected);
}

export type InboundEvent = {
  platform: "facebook" | "instagram";
  /** the page / Instagram account that received the message */
  accountId: string;
  /** the person who wrote (PSID / IGSID) — for an echo, the person the page wrote to */
  userId: string;
  mid: string;
  text: string;
  echo: boolean;
  /** set on echoes sent by an app (ours or another); absent when a human wrote in Meta's inbox */
  appId?: string;
  at: Date;
};

type Messaging = {
  sender?: { id?: string }; recipient?: { id?: string }; timestamp?: number;
  message?: { mid?: string; text?: string; is_echo?: boolean; app_id?: number | string; attachments?: { type?: string }[]; is_deleted?: boolean };
};

/** Text messages from a Messenger / Instagram webhook payload (reactions, reads, deletions… are ignored). */
export function parseMetaWebhook(body: unknown): InboundEvent[] {
  const b = body as { object?: string; entry?: { id?: string; messaging?: Messaging[] }[] };
  const platform = b?.object === "page" ? "facebook" : b?.object === "instagram" ? "instagram" : null;
  if (!platform || !Array.isArray(b.entry)) return [];
  const out: InboundEvent[] = [];
  for (const e of b.entry) {
    for (const m of e.messaging ?? []) {
      const msg = m.message;
      if (!msg?.mid || msg.is_deleted || !m.sender?.id || !m.recipient?.id) continue;
      const echo = !!msg.is_echo;
      const text = (msg.text ?? "").trim() || (msg.attachments?.length ? `[${msg.attachments.map((a) => a.type ?? "file").join(", ")}]` : "");
      if (!text) continue;
      out.push({
        platform,
        accountId: echo ? m.sender.id : m.recipient.id,
        userId: echo ? m.recipient.id : m.sender.id,
        mid: msg.mid,
        text: text.slice(0, 4000),
        echo,
        appId: msg.app_id != null ? String(msg.app_id) : undefined,
        at: new Date(m.timestamp ?? Date.now()),
      });
    }
  }
  return out;
}
