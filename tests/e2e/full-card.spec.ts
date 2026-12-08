import { expect, test } from "@playwright/test";
import { admin, deleteUserAndMerchants, signInWithBusiness } from "./helpers";

test("full stamps card: profile hides 'add', gives the reward, card back to 0", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "one run is enough");
  test.setTimeout(90_000);
  const db = admin();
  const u = await signInWithBusiness(page, "Salon Plein");
  try {
    const { data: m } = await db.from("merchants").select("id").eq("created_by", u.id).single();
    const { data: prog } = await db.from("loyalty_programs").insert({ merchant_id: m!.id, name: "Carte", type: "stamps", status: "active", stamps_required: 3 }).select("id").single();
    await db.from("rewards").insert({ merchant_id: m!.id, program_id: prog!.id, name: "Brushing offert", cost: 3 });
    const { data: cust } = await db.from("customers").insert({ merchant_id: m!.id, first_name: "Rim", phone: "+21622765432" }).select("id").single();
    await db.from("loyalty_cards").insert({ merchant_id: m!.id, program_id: prog!.id, customer_id: cust!.id, balance: 3, serial: `FC${Date.now()}`.slice(0, 10), public_token: `fc${crypto.randomUUID().replaceAll("-", "")}`, referral_code: `F${Date.now()}`.slice(-8) });

    await page.goto(`/dashboard/customers/${cust!.id}`);
    await expect(page.getByText("3 / 3")).toBeVisible();
    await expect(page.getByRole("button", { name: /^ajouter$|^add$/i })).toHaveCount(0);
    await page.getByTestId("profile-redeem").click();
    await page.getByRole("dialog").getByRole("button", { name: /^(utiliser|redeem)$/i }).click();
    await expect(page.getByText(/récompense validée|reward redeemed/i)).toBeVisible();
    await expect(page.getByText("0 / 3")).toBeVisible();
    await expect(page.getByTestId("profile-redeem")).toHaveCount(0);
    await expect(page.getByRole("button", { name: /^ajouter$|^add$/i })).toBeVisible();
  } finally {
    await deleteUserAndMerchants(u.id);
  }
});
