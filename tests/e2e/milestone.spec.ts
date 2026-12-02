import { expect, test } from "@playwright/test";
import { deleteUserAndMerchants, signInWithBusiness } from "./helpers";

test("gift on the way: given at stamp 2 without using stamps, once per card; shown on the card grid", async ({ page, browser }) => {
  test.setTimeout(90_000);
  const owner = await signInWithBusiness(page, "Spa Chemin");
  try {
    await page.goto("/dashboard/programs/new");
    await page.locator("#name").fill("Carte spa");
    await page.locator("#stamps_required").fill("4");
    await page.locator("#reward_title").fill("Soin offert");
    await page.locator("#cooldown_minutes").fill("0");
    await page.locator("form button[type=submit]").last().click();
    await page.waitForURL(/programs\/[0-9a-f-]{36}/);
    const programUrl = page.url().split("?")[0]!;

    // merchant adds a milestone gift at 2 stamps
    await page.goto(`${programUrl}?tab=rewards`);
    await page.getByRole("button", { name: /ajouter une récompense|add a reward/i }).click();
    await page.locator("#r-name").fill("-50% sur un soin");
    await page.locator("#r-cost").fill("2");
    await page.getByRole("switch", { name: /cadeau en chemin|gift on the way/i }).click();
    await page.getByRole("dialog").locator("button[type=submit]").click();
    await expect(page.getByText(/en chemin|on the way/i).first()).toBeVisible();

    await page.goto(`${programUrl}?tab=enroll`);
    const joinPath = (await page.locator("text=/\\/join\\/[a-z0-9]{8}/").first().textContent())!.match(/\/join\/[a-z0-9]{8}/)![0];
    const ctx = await browser.newContext({ extraHTTPHeaders: { "x-real-ip": `10.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}` } });
    const customer = await ctx.newPage();
    await customer.goto(joinPath);
    await customer.locator("#first_name").fill("Nour");
    const phone = `9${String(Date.now()).slice(-7)}`;
    await customer.locator("#phone").fill(phone);
    await customer.locator("input[name=consent]").check();
    await customer.locator("form button[type=submit]").click();
    await customer.waitForURL(/\/c\/[A-Za-z0-9_-]{24,}/);
    await expect(customer.locator("[data-milestone]")).toHaveCount(2); // the gift at 2 + the full card at 4

    await page.goto("/scan");
    await page.getByRole("button", { name: /saisie manuelle|manual entry/i }).click();
    await page.locator("input[placeholder='AB23CD45EF']").fill(phone);
    await page.getByRole("button", { name: /rechercher|search/i }).click();
    const gift = page.getByRole("listitem").filter({ hasText: "-50% sur un soin" });
    await expect(gift.getByRole("button")).toBeDisabled();
    const stamp = page.getByRole("button", { name: /\+1 (tampon|stamp)/i });
    await stamp.click();
    await expect(page.getByText(/\+1 ajouté|\+1 added/)).toBeVisible();
    await stamp.click();
    await expect(gift.getByRole("button")).toBeEnabled();
    await gift.getByRole("button").click();
    await expect(page.getByText(/les tampons restent|stamps stay/i)).toBeVisible();
    await expect(gift).toContainText(/déjà offert|already given/i);
    await expect(gift.getByRole("button")).toBeDisabled();
    await expect(page.locator(".font-display.text-5xl").first()).toHaveText("2/4");

    // customer card: stamps kept, gift no longer "ready"
    await customer.reload();
    await expect(customer.getByText(/cadeau débloqué|gift unlocked/i)).toHaveCount(0);
    await ctx.close();
  } finally {
    await deleteUserAndMerchants(owner.id);
  }
});
