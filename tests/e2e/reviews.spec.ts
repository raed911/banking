import { expect, test } from "@playwright/test";
import { admin, deleteUserAndMerchants, signInWithBusiness } from "./helpers";

const GOOGLE = "https://g.page/r/e2e-test/review";

test("reviews: Google link, automatic request settings, equal choice page, private feedback inbox", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "one run is enough");
  test.setTimeout(120_000);
  const db = admin();
  const u = await signInWithBusiness(page, "Salon Avis");
  try {
    const { data: m } = await db.from("merchants").select("id").eq("created_by", u.id).single();
    await page.goto("/dashboard/reviews");
    await expect(page.getByTestId("review-stats")).toBeVisible();
    await expect(page.getByTestId("review-qr-link")).toContainText(`/avis/${m!.id}`);

    // turning on the request without a Google link is refused
    const auto = page.getByTestId("review-auto-form");
    await auto.getByRole("switch").click();
    await auto.locator("button[type=submit]").click();
    await expect(auto.getByRole("alert")).toBeVisible();

    const link = page.getByTestId("review-link-form");
    await page.locator("#review_url").fill(GOOGLE);
    await link.locator("button[type=submit]").click();
    await expect.poll(async () => (await db.from("merchants").select("review_url").eq("id", m!.id).single()).data!.review_url).toBe(GOOGLE);

    // the message must keep the {avis} link
    await page.locator("#review-msg").fill("Merci {prenom} !");
    await auto.locator("button[type=submit]").click();
    await expect(auto.getByRole("alert")).toContainText("{avis}");
    await page.locator("#review-msg").fill("Merci {prenom} ! Votre avis : {avis}");
    await page.locator("#delay_value").fill("0"); // right after the visit
    await auto.locator("button[type=submit]").click();
    await expect.poll(async () => (await db.from("automations").select("enabled, delay_minutes, channel").eq("merchant_id", m!.id).eq("kind", "review").maybeSingle()).data)
      .toEqual({ enabled: true, delay_minutes: 0, channel: "wallet" });
    await page.locator("#delay_value").fill("3");
    await auto.locator("select[name=delay_unit]").selectOption("hours");
    await auto.locator("button[type=submit]").click();
    await expect.poll(async () => (await db.from("automations").select("delay_minutes").eq("merchant_id", m!.id).eq("kind", "review").single()).data!.delay_minutes).toBe(180);

    // a customer with a card
    const { data: prog, error: e1 } = await db.from("loyalty_programs").insert({ merchant_id: m!.id, name: "Carte", type: "stamps", status: "active", stamps_required: 8 }).select("id").single();
    const { data: cust, error: e2 } = await db.from("customers").insert({ merchant_id: m!.id, first_name: "Amel", phone: "+21622123456" }).select("id").single();
    const { data: card, error: e3 } = await db.from("loyalty_cards").insert({ merchant_id: m!.id, program_id: prog!.id, customer_id: cust!.id, serial: `RV${Date.now()}`.slice(0, 10), public_token: `rv${crypto.randomUUID().replaceAll("-", "")}`, referral_code: `R${Date.now()}`.slice(-8) }).select("public_token").single();
    expect([e1, e2, e3]).toEqual([null, null, null]);

    // the card page leads to the review page, where both choices are shown
    await page.goto(`/c/${card!.public_token}`);
    await page.getByTestId("card-review").click();
    await expect(page).toHaveURL(new RegExp(`/c/${card!.public_token}/avis$`));
    await expect(page.getByTestId("review-title")).toContainText("Salon Avis");
    await expect(page.getByTestId("review-google")).toBeVisible();
    await expect(page.getByTestId("review-private")).toBeVisible();
    await page.setViewportSize({ width: 390, height: 760 });
    await page.screenshot({ path: "test-results/review-choice.png" });
    await page.setViewportSize({ width: 1280, height: 800 });

    // Google: the click is counted, then the customer lands on Google's form
    await page.route("https://g.page/**", (r) => r.fulfill({ status: 200, contentType: "text/html", body: "<h1>google review form</h1>" }));
    await page.getByTestId("review-google").click();
    await page.waitForURL(GOOGLE);
    await expect.poll(async () => (await db.from("review_clicks").select("customer_id").eq("merchant_id", m!.id)).data).toEqual([{ customer_id: cust!.id }]);

    // private message with a rating
    await page.goto(`/c/${card!.public_token}/avis`);
    await page.getByTestId("review-private").click();
    const form = page.getByTestId("feedback-form");
    await form.getByRole("button", { pressed: false }).nth(3).click(); // 4 stars
    await page.locator("#fb-message").fill("Attente un peu longue, mais très bon accueil.");
    await expect(page.locator("#fb-contact")).toHaveCount(0); // the card already identifies the customer
    await form.locator("button[type=submit]").click();
    await expect(page.getByTestId("feedback-sent")).toBeVisible();
    await expect(page.getByTestId("review-google-after")).toBeVisible();
    const { data: fb } = await db.from("customer_feedback").select("rating, customer_id, source, status").eq("merchant_id", m!.id);
    expect(fb).toEqual([{ rating: 4, customer_id: cust!.id, source: "card", status: "new" }]);

    // counter QR page: asks for a contact
    await page.goto(`/avis/${m!.id}`);
    await page.getByTestId("review-private").click();
    await page.locator("#fb-message").fill("Super coupe !");
    await page.locator("#fb-contact").fill("+216 22 000 111");
    await page.getByTestId("feedback-form").locator("button[type=submit]").click();
    await expect(page.getByTestId("feedback-sent")).toBeVisible();

    // inbox
    await page.goto("/dashboard/reviews");
    const list = page.getByTestId("feedback-list");
    await expect(list).toContainText("Attente un peu longue");
    await expect(list).toContainText("+216 22 000 111");
    await expect(page.getByTestId("review-stats")).toContainText("2");
    await list.locator("li", { hasText: "Super coupe" }).getByTestId("feedback-toggle").click();
    await expect.poll(async () => (await db.from("customer_feedback").select("status").eq("merchant_id", m!.id).eq("source", "qr").single()).data!.status).toBe("handled");
    await page.screenshot({ path: "test-results/reviews.png", fullPage: true });
  } finally {
    await deleteUserAndMerchants(u.id);
  }
});
