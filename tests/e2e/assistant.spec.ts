import { expect, test } from "@playwright/test";
import { admin, createConfirmedUser, deleteUserAndMerchants } from "./helpers";

test("assistant: settings, connected channel, conversation thread and take over (no real Meta)", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "one run is enough");
  test.setTimeout(120_000);
  const db = admin();
  const u = await createConfirmedUser("assistant");
  try {
    await page.goto("/login");
    await page.locator("#email").fill(u.email);
    await page.locator("#password").fill(u.password);
    await page.locator("button[type=submit]").click();
    await page.waitForURL(/\/onboarding/);
    await page.locator("#name").fill("Salon Assistant");
    await page.locator("form button[type=submit]").click();
    await page.waitForURL(/\/dashboard/);
    const { data: m } = await db.from("merchants").select("id").eq("created_by", u.id).single();

    // paid add-on: the page first offers 1 / 6 / 12 months; choosing one creates the invoice to pay
    await page.goto("/dashboard/assistant");
    await expect(page.getByTestId("assistant-paywall")).toBeVisible();
    await expect(page.getByTestId("assistant-plans").getByRole("radio")).toHaveCount(3);
    await page.getByTestId("assistant-plans").getByRole("radio").nth(2).click();
    await page.getByTestId("assistant-plan-submit").click();
    await expect(page.getByTestId("assistant-invoice")).toBeVisible();
    const { data: inv } = await db.from("invoices").select("kind, status, line_items").eq("merchant_id", m!.id).eq("kind", "assistant").single();
    expect(inv!.status).toBe("open");
    expect((inv!.line_items as { interval_months: number }[])[0]!.interval_months).toBe(12);
    // VAYRO records the payment (admin) → the assistant page opens
    await db.from("assistant_subscriptions").insert({ merchant_id: m!.id, active_until: new Date(Date.now() + 30 * 86400_000).toISOString(), months: 1 });
    await page.reload();
    await expect(page.getByTestId("assistant-paywall")).toHaveCount(0);
    await expect(page.getByTestId("assistant-until")).toBeVisible();
    await expect(page.getByTestId("usage")).toContainText("0 / 1000");
    await expect(page.getByTestId("connect-meta").or(page.getByRole("alert")).first()).toBeVisible();
    // turning it on without business information is refused
    const form = page.getByTestId("assistant-settings");
    await form.getByRole("switch").first().click();
    await form.locator("button[type=submit]").click();
    await expect(form.getByRole("alert")).toBeVisible();
    await page.locator("#as-info").fill("Salon de coiffure, Ariana. Coupe homme 15 DT. Ouvert lun-sam 9h-19h.");
    await form.locator("button[type=submit]").click();
    await expect(form.getByRole("status")).toBeVisible();
    const { data: s } = await db.from("assistant_settings").select("enabled, business_info").eq("merchant_id", m!.id).single();
    expect(s!.enabled).toBe(true);

    // a channel and a handed-over conversation, as the webhook would have stored them
    const ext = `${Date.now()}`;
    const { data: ch } = await db.from("social_channels").insert({ merchant_id: m!.id, platform: "instagram", external_id: ext, page_id: ext, name: "Salon IG", username: "salon.ig" }).select("id").single();
    const { data: c } = await db.from("conversations").insert({ merchant_id: m!.id, channel_id: ch!.id, platform: "instagram", external_user_id: "u1", contact_name: "Amira", status: "human", handoff_reason: "réclamation", unread: 1, last_inbound_at: new Date().toISOString() }).select("id").single();
    await db.from("conversation_messages").insert([
      { conversation_id: c!.id, merchant_id: m!.id, direction: "in", author: "customer", body: "Bonjour, c'est combien la coupe ?" },
      { conversation_id: c!.id, merchant_id: m!.id, direction: "out", author: "assistant", body: "Bonjour ! La coupe homme est à 15 DT." },
    ]);
    await page.reload();
    await expect(page.getByTestId("channels")).toContainText("@salon.ig");
    await expect(page.getByTestId("conversations")).toContainText("Amira");
    await page.getByTestId("conversations").getByText("Amira").click();
    await expect(page.getByTestId("thread")).toContainText("15 DT");
    // a new customer message shows up live, without reloading (Realtime; the polling fallback is 20 s)
    await db.from("conversation_messages").insert({ conversation_id: c!.id, merchant_id: m!.id, direction: "in", author: "customer", body: "Et la barbe ?" });
    await expect(page.getByTestId("thread")).toContainText("Et la barbe ?", { timeout: 12_000 });
    await expect.poll(async () => (await db.from("conversations").select("unread").eq("id", c!.id).single()).data!.unread).toBe(0);
    await page.getByRole("button", { name: /Rendre à l'assistant|Hand back|إرجاعها/ }).click();
    await expect.poll(async () => (await db.from("conversations").select("status").eq("id", c!.id).single()).data!.status).toBe("bot");
    await page.screenshot({ path: "test-results/assistant-thread.png", fullPage: true });
  } finally {
    await deleteUserAndMerchants(u.id);
  }
});
