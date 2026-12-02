import { expect, test } from "@playwright/test";
import { admin, deleteUserAndMerchants, signInWithBusiness } from "./helpers";

test("coupon design: own colours, name and photo for the Wallet coupon, then back to the card's design", async ({ page }) => {
  const owner = await signInWithBusiness(page, "Salon Design");
  try {
    const { data: mem } = await admin().from("merchant_members").select("merchant_id").eq("user_id", owner.id).single();
    const { data: c } = await admin().from("coupons").insert({ merchant_id: mem!.merchant_id, name: "Fête", code: "FETE15", kind: "fixed", value: 15, status: "active" }).select("id").single();
    await page.goto("/dashboard/coupons");
    await page.getByRole("link", { name: /^design$/i }).click();
    await page.waitForURL(/coupons\/[0-9a-f-]{36}\/design/);
    await expect(page.getByText(/utilise le design de la carte|uses the loyalty card/i)).toBeVisible();
    await expect(page.getByTestId("coupon-ticket")).toContainText("-15 TND");

    await page.getByRole("button", { name: "Ocean" }).click();
    await page.locator("#coupon_logo_text").fill("Salon Leila");
    await page.getByLabel(/photo de fond|background photo/i).setInputFiles({ name: "bg.png", mimeType: "image/png", buffer: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64") });
    await expect(page.getByTestId("coupon-ticket").locator("img").first()).toBeVisible();
    await expect(page.getByTestId("coupon-ticket")).toContainText("Salon Leila");
    await expect(page.getByTestId("coupon-ticket")).toHaveCSS("background-color", "rgb(11, 59, 92)");
    await page.getByRole("button", { name: /^(enregistrer|save)$/i }).click();
    await expect(page.getByText(/design enregistré|design saved/i)).toBeVisible();
    const { data: saved } = await admin().from("coupons").select("background_color, logo_text, strip_path").eq("id", c!.id).single();
    expect(saved).toMatchObject({ background_color: "#0B3B5C", logo_text: "Salon Leila" });
    expect(saved!.strip_path).toMatch(new RegExp(`^${mem!.merchant_id}/coupons/`));

    // the list shows the coupon in its colours; reset goes back to the card's design
    await page.goto("/dashboard/coupons");
    await page.getByRole("link", { name: /^design$/i }).click();
    await page.getByRole("button", { name: /utiliser le design de la carte|use the card's design/i }).click();
    await expect(page.getByText(/design enregistré|design saved/i)).toBeVisible();
    const { data: reset } = await admin().from("coupons").select("background_color, strip_path").eq("id", c!.id).single();
    expect(reset).toEqual({ background_color: null, strip_path: null });
  } finally {
    await deleteUserAndMerchants(owner.id);
  }
});
