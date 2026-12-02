import { createHmac } from "node:crypto";
import { expect, test } from "@playwright/test";
import { admin, deleteUserAndMerchants, signInWithBusiness } from "./helpers";

const token = (id: string) => `${id}.${createHmac("sha256", process.env.QR_SIGNING_SECRET!).update(`unsub:${id}`).digest("base64url").slice(0, 22)}`;

test("email unsubscribe: confirmation page, one-click POST, tampered link refused, stored on the customer", async ({ page, request }) => {
  const owner = await signInWithBusiness(page, "Café Désabo");
  try {
    const { data: mem } = await admin().from("merchant_members").select("merchant_id").eq("user_id", owner.id).single();
    const { data: rows } = await admin().from("customers").insert([
      { merchant_id: mem!.merchant_id, first_name: "Amel", email: `amel-${Date.now()}@example.com`, marketing_consent: true },
      { merchant_id: mem!.merchant_id, first_name: "Karim", email: `karim-${Date.now()}@example.com`, marketing_consent: true },
    ]).select("id");
    const [amel, karim] = rows!.map((r) => r.id);

    // tampered link → 404
    expect((await request.get(`/u/${amel}.AAAAAAAAAAAAAAAAAAAAAA`)).status()).toBe(404);

    // browser: confirmation page, then done
    await page.goto(`/u/${token(amel!)}`);
    await expect(page.getByText("Café Désabo").first()).toBeVisible();
    await page.getByRole("button", { name: /me désinscrire|unsubscribe me/i }).click();
    await expect(page.getByRole("heading", { name: /c'est fait|^done$/i })).toBeVisible();

    // mail app one-click (RFC 8058)
    expect((await request.post(`/api/email/unsubscribe/${token(karim!)}`, { data: "List-Unsubscribe=One-Click" })).status()).toBe(200);
    const { data: after } = await admin().from("customers").select("email_unsubscribed_at").in("id", [amel!, karim!]);
    expect(after!.every((c) => c.email_unsubscribed_at)).toBe(true);

  } finally {
    await deleteUserAndMerchants(owner.id);
  }
});
