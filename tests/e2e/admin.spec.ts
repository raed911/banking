import { expect, test } from "@playwright/test";
import { admin, createConfirmedUser, deleteUserAndMerchants, enrollTotp, signInWithBusiness, totp } from "./helpers";

test("non-admins cannot open the super admin area", async ({ page }) => {
  const user = await signInWithBusiness(page, "Boutique Normale");
  try {
    await page.goto("/admin");
    await expect(page).toHaveURL(/\/dashboard/);
  } finally {
    await deleteUserAndMerchants(user.id);
  }
});

test("super admin records a cash payment and activates a subscription", async ({ page, browser }) => {
  test.setTimeout(90_000);
  // a merchant on trial
  const merchantCtx = await browser.newContext();
  const merchantPage = await merchantCtx.newPage();
  const owner = await signInWithBusiness(merchantPage, `Salon Admin ${Date.now()}`);
  await merchantCtx.close();
  // the platform admin
  const boss = await createConfirmedUser("admin");
  await admin().from("platform_admins").insert({ user_id: boss.id, role: "admin" });
  try {
    // an admin without 2FA is sent to set it up
    await page.goto("/login");
    await page.locator("#email").fill(boss.email);
    await page.locator("#password").fill(boss.password);
    await page.locator("button[type=submit]").click();
    await page.waitForURL(/\/(onboarding|dashboard)/);
    await page.goto("/admin");
    await expect(page).toHaveURL(/\/account\?require=mfa/);
    await page.context().clearCookies();

    // with 2FA enrolled, login asks for the code, then the admin area opens
    const secret = await enrollTotp(boss.email, boss.password);
    await page.goto("/login?next=%2Fadmin");
    await page.locator("#email").fill(boss.email);
    await page.locator("#password").fill(boss.password);
    await page.locator("button[type=submit]").click();
    await page.waitForURL(/\/account\/mfa/);
    await page.getByLabel(/code|الرمز/i).fill(totp(secret));
    await page.getByRole("button", { name: /continuer|continue|متابعة/i }).click();
    await page.waitForURL(/\/admin$/);
    await expect(page.getByText(/MRR/)).toBeVisible();
    await page.goto("/admin/merchants?q=Salon%20Admin");
    await page.locator("main a[href*='/admin/merchants/']").first().click();
    await page.waitForURL(/admin\/merchants\/[0-9a-f-]{36}/);
    await page.locator("#price_id").selectOption({ index: 1 });
    await page.locator("#reference").fill("REC-0001");
    await page.locator("form", { has: page.locator("#price_id") }).locator("button[type=submit]").click();
    await expect(page.getByRole("status")).toBeVisible();
    await page.reload();
    await expect(page.getByText("REC-0001")).toBeVisible();
    await expect(page.locator("main").getByText(/^(Actif|Active)$/).first()).toBeVisible();

    // assistant add-on: off until paid; the admin records 6 months → active
    const plan = page.getByTestId("admin-assistant-plan");
    await expect(plan).toContainText(/non activé|not active/i);
    await plan.locator("#a-months").selectOption("6");
    await plan.locator("#a-reference").fill("AI-0001");
    await page.getByTestId("admin-assistant-save").click();
    await expect(plan.getByRole("status")).toBeVisible();
    await page.reload();
    await expect(page.getByTestId("admin-assistant-plan")).toContainText(/actif jusqu|active until/i);
    await page.goto("/admin/plans");
    await expect(page.getByTestId("assistant-prices").locator("input[name^='amount:']")).toHaveCount(3);
    await page.goBack();

    // support access: the admin enters the merchant's account as owner, sets things up, then leaves
    const merchantId = page.url().split("/").pop()!;
    await page.getByRole("button", { name: /gérer ce compte|manage this account/i }).click();
    await page.waitForURL(/\/dashboard$/);
    await expect(page.getByTestId("support-banner")).toContainText(/Salon Admin/);
    await page.goto("/dashboard/coupons");
    await expect(page.getByTestId("support-banner")).toBeVisible();
    // the merchant's invoice (linked from the invoice email) is printable from Billing
    await page.goto("/dashboard/billing");
    await page.getByRole("link", { name: /^(voir|view)$/i }).first().click();
    await page.waitForURL(/billing\/invoices\/[0-9a-f-]{36}/);
    await expect(page.getByText(/VAY-\d{4}-\d{6}/).first()).toBeVisible();
    // newest first: the assistant invoice, labelled as such
    await expect(page.getByText(/AI-0001/)).toBeVisible();
    await expect(page.getByText(/Assistant IA VAYRO · 6 mois|VAYRO AI assistant · 6 months/)).toBeVisible();
    await page.goto("/dashboard/employees");
    await expect(page.locator("main")).not.toContainText(boss.email);
    const { data: note } = await admin().from("notifications").select("type").eq("merchant_id", merchantId).eq("type", "support.access");
    expect(note?.length).toBe(1);
    await page.getByRole("button", { name: /quitter le compte|leave the account/i }).click();
    await page.waitForURL(new RegExp(`/admin/merchants/${merchantId}$`));
    const { data: left } = await admin().from("merchant_members").select("id").eq("merchant_id", merchantId).eq("user_id", boss.id);
    expect(left).toEqual([]);

    // white-label partner: create it, open its console (partner notified), leave
    const slug = `e2e-${Date.now().toString(36)}`;
    await page.goto("/admin/partners");
    await page.locator("#np-name").fill("Partenaire E2E");
    await page.locator("#np-slug").fill(slug);
    await page.locator("#np-credit").fill("5000");
    await page.getByRole("button", { name: /^(créer|create)$/i }).click();
    await page.waitForURL(/admin\/partners\/[0-9a-f-]{36}/);
    const partnerId = page.url().split("/").pop()!;
    try {
      await expect(page.getByText(/5\s000|5,000/).first()).toBeVisible();
      await page.getByRole("button", { name: /ouvrir l'espace|open console/i }).click();
      await page.waitForURL(/\/partner$/);
      await expect(page.getByTestId("partner-admin-banner")).toContainText("Partenaire E2E");
      await expect(page.getByTestId("partner-credit")).toContainText(/5\s000|5,000/);
      const { data: notice } = await admin().from("partner_notices").select("kind").eq("partner_id", partnerId);
      expect(notice).toEqual([{ kind: "admin_access" }]);
      await page.getByRole("button", { name: /^(quitter|leave)$/i }).click();
      await page.waitForURL(new RegExp(`/admin/partners/${partnerId}$`));

      // the partner's businesses: listed on its page, tagged and filterable in Businesses, split on the overview
      await admin().from("merchants").update({ partner_id: partnerId }).eq("id", merchantId);
      await page.reload();
      await expect(page.getByTestId("admin-partner-merchants")).toContainText(/Salon Admin/);
      await page.goto(`/admin/merchants?scope=${partnerId}`);
      await expect(page.locator("main")).toContainText("🤝 Partenaire E2E");
      await page.goto("/admin/merchants?scope=direct&q=Salon%20Admin");
      await expect(page.locator("main")).not.toContainText("🤝 Partenaire E2E");
      await page.goto(`/admin?scope=${partnerId}`);
      await expect(page.getByTestId("admin-scope")).toContainText("Partenaire E2E");
      await expect(page.getByTestId("admin-partners-due")).toBeVisible();
    } finally {
      await admin().from("partners").delete().eq("id", partnerId);
    }
  } finally {
    await admin().from("platform_admins").delete().eq("user_id", boss.id);
    await deleteUserAndMerchants(owner.id);
    await deleteUserAndMerchants(boss.id);
  }
});
