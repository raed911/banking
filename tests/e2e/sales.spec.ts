import { expect, test, type Page } from "@playwright/test";
import { admin, createConfirmedUser, deleteUserAndMerchants } from "./helpers";

async function login(page: Page, u: { email: string; password: string }) {
  await page.goto("/login");
  await page.locator("#email").fill(u.email);
  await page.locator("#password").fill(u.password);
  await page.locator("button[type=submit]").click();
}

test("sales rep: personal link attributes the business, commission shows in the rep's portal", async ({ browser }, info) => {
  test.skip(info.project.name !== "desktop", "one run is enough");
  test.setTimeout(120_000);
  const db = admin();
  const code = `rep-${Math.random().toString(36).slice(2, 8)}`;
  const repUser = await createConfirmedUser("rep");
  const merchantUser = await createConfirmedUser("repmerchant");
  const { data: rep, error } = await db.from("sales_reps").insert({ full_name: "Sami Commercial", email: repUser.email, code, monthly_target: 3, target_bonus_millimes: 100000 }).select("id").single();
  expect(error).toBeNull();
  try {
    // 1) a business opens the rep's link, then signs up: it is credited to the rep
    const m = await (await browser.newContext()).newPage();
    await m.goto(`/r/${code}`);
    await m.waitForURL(/\/register/);
    await login(m, merchantUser);
    await m.waitForURL(/\/onboarding/);
    await m.locator("#name").fill("Boutique du commercial");
    await m.locator("form button[type=submit]").click();
    await m.waitForURL(/\/onboarding\/templates/);
    const { data: merchant } = await db.from("merchants").select("id, sales_rep_id").eq("created_by", merchantUser.id).single();
    expect(merchant!.sales_rep_id).toBe(rep!.id);
    // 2) the business pays 3 months (297 DT) → 20 % = 59,4 DT for the rep
    await db.from("payments").insert({ merchant_id: merchant!.id, amount_millimes: 297000, method: "cash", received_at: new Date().toISOString() });

    // 3) the rep signs in and lands in their own portal
    const r = await (await browser.newContext()).newPage();
    await login(r, repUser);
    await r.waitForURL(/\/sales/);
    await expect(r.getByTestId("sales-new")).toContainText("1");
    await expect(r.getByTestId("sales-new")).toContainText("/ 3");
    await expect(r.getByTestId("sales-commissions")).toContainText("59,4");
    await expect(r.getByTestId("sales-total")).toContainText("659,4"); // 600 salary + 59,4
    await expect(r.getByTestId("rep-link")).toContainText(`/r/${code}`);
    await expect(r.getByTestId("sales-merchants")).toContainText("Boutique du commercial");
    await expect(r.getByTestId("sales-lines")).toContainText("20");
    await expect(r.getByTestId("sales-rules")).toContainText("600");
    // 4) the rep cannot reach the merchant dashboard nor the admin
    await r.goto("/dashboard");
    await r.waitForURL(/\/sales/);
    // 5) the rep opens their demo business to show prospects: a full merchant dashboard, marked as demo
    await r.getByTestId("open-demo").click();
    await r.waitForURL(/\/dashboard$/);
    await expect(r.getByTestId("demo-banner")).toBeVisible();
    const { data: demo } = await db.from("sales_reps").select("demo_merchant_id").eq("id", rep!.id).single();
    expect(demo!.demo_merchant_id).toBeTruthy();
    await r.goto("/dashboard/programs");
    await expect(r.getByTestId("demo-banner")).toBeVisible();
    await r.getByTestId("demo-banner").getByRole("link").click();
    await r.waitForURL(/\/sales$/);
    // signing in again still lands in the sales portal, not the demo
    await r.context().clearCookies();
    await login(r, repUser);
    await r.waitForURL(/\/sales$/);
  } finally {
    await deleteUserAndMerchants(merchantUser.id);
    await db.from("sales_reps").delete().eq("id", rep!.id);
    await deleteUserAndMerchants(repUser.id);
  }
});
