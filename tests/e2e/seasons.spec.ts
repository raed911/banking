import { expect, test } from "@playwright/test";
import { admin, deleteUserAndMerchants, signInWithBusiness } from "./helpers";

test("schedule a seasonal theme on a loyalty card, then remove it", async ({ page }) => {
  const user = await signInWithBusiness(page);
  try {
    await page.goto("/dashboard/programs/new");
    await page.waitForLoadState("load");
    await page.locator("#name").fill("Carte saison");
    await page.locator("#stamps_required").fill("10");
    await page.locator("#reward_title").fill("Surprise");
    await page.locator("form button[type=submit]").last().click();
    await page.waitForURL(/programs\/[0-9a-f-]{36}/);
    const programId = page.url().match(/programs\/([0-9a-f-]{36})/)![1]!;

    // pick "Nouvel An": dates are suggested, the preview takes the theme's banner
    await page.getByRole("button", { name: /Nouvel An|New Year/ }).click();
    await expect(page.locator("#season_starts")).not.toHaveValue("");
    await expect(page.locator("#season_ends")).not.toHaveValue("");
    await expect(page.locator('img[src="/seasons/newyear.png"]').last()).toBeVisible();
    // a period that is on today: the cards switch right away
    const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Tunis" }).format(new Date());
    await page.locator("#season_starts").fill(today);
    await page.locator("#season_message").fill("-20% pour les fêtes 🎄");
    if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/season-picker-${test.info().project.name}.png`, fullPage: true });
    await page.getByRole("button", { name: /enregistrer|save/i }).last().click();
    await expect(page.getByText(/Thème enregistré|Theme saved/)).toBeVisible();

    const { data } = await admin().from("card_designs").select("season_theme, season_starts, season_message, season_state").eq("program_id", programId).single();
    expect(data).toMatchObject({ season_theme: "newyear", season_starts: today, season_message: "-20% pour les fêtes 🎄", season_state: "newyear" });

    // banners are served publicly (Google Wallet fetches them)
    const res = await page.request.get("/seasons/newyear.png");
    expect(res.headers()["content-type"]).toContain("image/png");

    // remove it
    await page.reload();
    await page.getByRole("button", { name: /Aucun thème|No theme/ }).click();
    await page.getByRole("button", { name: /enregistrer|save/i }).last().click();
    await expect(page.getByText(/Thème enregistré|Theme saved/)).toBeVisible();
    const { data: after } = await admin().from("card_designs").select("season_theme, season_state").eq("program_id", programId).single();
    expect(after).toEqual({ season_theme: null, season_state: null });
  } finally {
    await deleteUserAndMerchants(user.id);
  }
});
