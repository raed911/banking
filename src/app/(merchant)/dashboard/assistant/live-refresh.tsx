"use client";
import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

/** Re-renders the page when a conversation of this business changes (Realtime, with a slow polling fallback). */
export function LiveRefresh({ merchantId, conversationId }: { merchantId: string; conversationId?: string }) {
  const router = useRouter();
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const refresh = () => { clearTimeout(timer); timer = setTimeout(() => router.refresh(), 400); };
    const supabase = createClient();
    const channel = supabase.channel(`inbox:${conversationId ?? merchantId}`)
      .on("postgres_changes", conversationId
        ? { event: "INSERT", schema: "public", table: "conversation_messages", filter: `conversation_id=eq.${conversationId}` }
        : { event: "*", schema: "public", table: "conversations", filter: `merchant_id=eq.${merchantId}` }, refresh)
      .subscribe();
    // fallback if the live connection drops: refresh every 20 s while the tab is visible
    const poll = setInterval(() => { if (document.visibilityState === "visible") router.refresh(); }, 20_000);
    const onFocus = () => refresh();
    window.addEventListener("focus", onFocus);
    return () => { clearTimeout(timer); clearInterval(poll); window.removeEventListener("focus", onFocus); supabase.removeChannel(channel); };
  }, [merchantId, conversationId, router]);
  return null;
}
