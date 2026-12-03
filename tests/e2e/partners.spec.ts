import { chromium, expect, test, type Page } from "@playwright/test";
import { admin, createConfirmedUser, deleteUserAndMerchants } from "./helpers";

/**
 * White label, seen from a partner's own domain: *.localhost points to the local server,
 * so the Host header is the partner's domain exactly like in production.
 */
const PORT = 3100;

async function login(page: Page, base: string, u: { email: string; password: string }) {
  await page.goto(`${base}/login`);
  await page.locator("#email").fill(u.email);
  await page.locator("#password").fill(u.password);
  await page.locator("button[type=submit]").click();
}

test("partner domain: own brand, merchant attached, activation on credit, special price, statement and payment", async ({}, info) => {
  test.skip(info.project.name !== "desktop", "one run is enough");
  test.setTimeout(150_000);
  const db = admin();
  const tag = Math.random().toString(36).slice(2, 8);
  const domain = `p${tag}.localhost`; // *.localhost is a secure context: login cookies work over http like on the https domain
  const base = `http://${domain}:${PORT}`;
  const owner = await createConfirmedUser("partner");
  const merchantUser = await createConfirmedUser("ptmerchant");
  const { data: partner } = await db.from("partners").insert({ name: `Sharikto ${tag}`, slug: `sharikto-${tag}`, domain, credit_limit_millimes: 1_200_000, primary_color: "#0B3B5C", accent_color: "#7FD1FF", support_email: "support@sharikto.example" }).select("id").single();
  await db.from("partner_plans").insert([{ partner_id: partner!.id, label: "1 mois", months: 1, reference_millimes: 99000 }, { partner_id: partner!.id, label: "12 mois", months: 12, reference_millimes: 999000 }]);
  await db.from("partner_members").insert({ partner_id: partner!.id, user_id: owner.id });
  const browser = await chromium.launch({ executablePath: process.env.PW_CHROMIUM_PATH ?? (process.env.CI ? undefined : "/opt/pw-browsers/chromium"), args: [`--host-resolver-rules=MAP *.vayro-test.tn 127.0.0.1`] });
  try {
    // 1) a merchant signs up on the partner's domain: partner's name everywhere, no VAYRO
    const m = await (await browser.newContext()).newPage();
    await m.goto(base); // the partner's own home page, not VAYRO's marketing site
    await expect(m.getByTestId("partner-home")).toBeVisible();
    await expect(m.locator("[data-brand=partner]").first()).toContainText(`Sharikto ${tag}`);
    expect(await m.title()).toContain(`Sharikto ${tag}`);
    await expect(m.locator("body")).not.toContainText("VAYRO");
    await m.goto(`${base}/pricing`); // the partner's own prices page, in its colours
    await expect(m.getByTestId("partner-pricing")).toContainText("999");
    await expect(m.locator("body")).not.toContainText("VAYRO");
    await m.goto(`${base}/login`);
    await expect(m.locator("[data-brand=partner]").first()).toContainText(`Sharikto ${tag}`);
    await expect(m.locator("body")).not.toContainText("VAYRO"); // footer and side panel too
    await login(m, base, merchantUser);
    await m.waitForURL(/\/onboarding/);
    await m.locator("#name").fill("Salon du partenaire");
    await m.locator("form button[type=submit]").click();
    await m.waitForURL(/\/dashboard/);
    await expect(m.locator("body")).not.toContainText("VAYRO");
    // the interface takes the partner's colours instead of VAYRO's lime and navy
    const vars = await m.evaluate(() => { const c = getComputedStyle(document.documentElement); return [c.getPropertyValue("--color-lime-300").trim().toLowerCase(), c.getPropertyValue("--color-ink-900").trim().toLowerCase()]; });
    expect(vars[0]).not.toBe("#c6f36b");
    expect(vars[1]).not.toBe("#101828");
    const { data: merchant } = await db.from("merchants").select("id, partner_id").eq("created_by", merchantUser.id).single();
    expect(merchant!.partner_id).toBe(partner!.id);
    await m.goto(`${base}/dashboard/billing`);
    await expect(m.getByTestId("partner-billing")).toContainText(`Sharikto ${tag}`);
    await expect(m.getByTestId("partner-billing")).toContainText("support@sharikto.example");
    // the partner's prices, and a request that reaches the partner's console
    await expect(m.getByTestId("plan-picker")).toContainText("999");
    await m.getByTestId("plan-picker").getByRole("button", { name: new RegExp(`Sharikto ${tag}`) }).click();
    await expect(m.getByTestId("plan-picker").getByText(/demande envoyée|request sent/i)).toBeVisible();

    // 2) the partner activates one year at 1 100 TND: full price on the credit, VAYRO share 499.5
    const p = await (await browser.newContext()).newPage();
    await login(p, base, owner);
    await p.waitForURL(/\/partner$/);
    await p.goto(`${base}/onboarding`); // a partner never lands on "create your business"
    await p.waitForURL(/\/partner$/);
    await expect(p.getByTestId("partner-merchants")).toContainText("Salon du partenaire");
    await expect(p.locator("body")).toContainText(/Salon du partenaire demande la formule 12 mois/);
    await p.getByRole("button", { name: /activer \/ renouveler|activate \/ renew/i }).click();
    await p.locator("#pa-plan").selectOption({ index: 1 });
    await p.locator("#pa-locations").fill("2"); // two points of sale: VAYRO's share counts both
    await expect(p.getByTestId("pa-share")).toContainText("999");
    await p.locator("#pa-locations").fill("1");
    await p.locator("#pa-price").fill("1100");
    await p.getByRole("button", { name: /confirmer l'activation|confirm activation/i }).click();
    await expect(p.getByTestId("partner-activations")).toContainText("1 100");
    await expect(p.getByTestId("partner-due")).toContainText("499");
    const { data: sub } = await db.from("subscriptions").select("status, current_period_end").eq("merchant_id", merchant!.id).single();
    expect(sub!.status).toBe("active");
    expect(Date.parse(sub!.current_period_end!)).toBeGreaterThan(Date.now() + 330 * 86400000);

    // 3) a price below reference waits for VAYRO; not enough credit is refused
    await p.getByRole("button", { name: /activer \/ renouveler|activate \/ renew/i }).click();
    await p.locator("#pa-plan").selectOption({ index: 0 });
    await p.locator("#pa-price").fill("70");
    await expect(p.getByText(/accord|approval/i).first()).toBeVisible();
    await p.getByRole("button", { name: /confirmer l'activation|confirm activation/i }).click();
    await expect(p.getByTestId("partner-activations")).toContainText(/en attente d'accord|awaiting approval/i);
    await p.getByRole("button", { name: /activer \/ renouveler|activate \/ renew/i }).click();
    await p.locator("#pa-plan").selectOption({ index: 1 });
    await p.getByRole("button", { name: /confirmer l'activation|confirm activation/i }).click();
    await expect(p.getByText(/crédit insuffisant|not enough credit/i)).toBeVisible();

    // the partner opens its business's account to set it up (business notified), then leaves back to its console
    await p.goto(`${base}/partner`);
    await p.getByTestId("partner-merchants").getByRole("button", { name: /^(gérer|manage)$/i }).click();
    await p.waitForURL((u) => u.pathname === "/dashboard");
    await expect(p.getByTestId("support-banner")).toContainText("Salon du partenaire");
    const { data: note } = await db.from("notifications").select("title").eq("merchant_id", merchant!.id).eq("type", "support.access");
    expect(note?.[0]?.title).toContain(`Sharikto ${tag}`);
    await p.getByRole("button", { name: /quitter le compte|leave the account/i }).click();
    await p.waitForURL((u) => u.pathname === "/partner");

    // the partner writes its own home page text
    await p.goto(`${base}/partner/settings`);
    await p.locator("#pl-title").fill(`Fidélité par Sharikto ${tag}`);
    await p.locator("#pl-points").fill("Point un\nPoint deux");
    await p.getByTestId("partner-landing-form").getByRole("button", { name: /enregistrer|save/i }).click();
    await expect(p.getByTestId("partner-landing-form").getByText(/enregistré|saved/i)).toBeVisible();
    await expect.poll(async () => { await m.goto(base); return m.locator("h1").innerText(); }, { timeout: 90_000, intervals: [3000] }).toContain(`Fidélité par Sharikto ${tag}`);
    await expect(m.getByTestId("partner-home-points").locator("li")).toHaveCount(2);

    // the partner chooses the price it shows (12 months at 899): its pricing page follows
    const yearField = p.getByTestId("partner-prices-form").getByLabel("12 mois");
    await yearField.fill("899");
    await p.getByTestId("partner-prices-form").getByRole("button", { name: /enregistrer|save/i }).click();
    await expect(p.getByTestId("partner-prices-form").getByText(/enregistrés|saved/i)).toBeVisible();
    await m.goto(`${base}/pricing`);
    await expect(m.getByTestId("partner-pricing")).toContainText("899");

    // 4) a paid statement frees the credit and is listed for the partner
    // (admin RPCs need an MFA admin session: covered by the SQL tests; here the paid statement is written directly)
    const { data: s2 } = await db.from("partner_settlements").insert({ partner_id: partner!.id, number: `PRT-E2E-${tag}`, sales_millimes: 1_100_000, due_millimes: 499_500, activations: 1, due_at: new Date(Date.now() + 10 * 86400000).toISOString(), status: "paid", paid_at: new Date().toISOString() }).select("id").single();
    await db.from("partner_activations").update({ settlement_id: s2!.id }).eq("partner_id", partner!.id).eq("status", "active");
    await p.goto(`${base}/partner/statements`);
    await expect(p.getByTestId("partner-statements")).toContainText(`PRT-E2E-${tag}`);
    await p.goto(`${base}/partner`);
    await expect(p.getByTestId("partner-credit")).toContainText("1 200");
  } finally {
    await browser.close();
    await deleteUserAndMerchants(merchantUser.id);
    await db.from("partners").delete().eq("id", partner!.id);
    await db.auth.admin.deleteUser(owner.id);
  }
});
