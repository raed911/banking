import { expect, test } from "@playwright/test";
import { admin, createConfirmedUser } from "./helpers";

test("password reset by 6-digit code: code + new password in one step, then sign in with it", async ({ page }) => {
  const user = await createConfirmedUser("reset");
  try {
    // the code Supabase puts in the email (generated here so no real email goes to a test address)
    const { data } = await admin().auth.admin.generateLink({ type: "recovery", email: user.email });
    const code = data.properties!.email_otp;
    await page.goto(`/forgot-password?step=code&email=${encodeURIComponent(user.email)}`);
    await expect(page.getByTestId("reset-code")).toContainText(user.email);
    await page.getByRole("textbox", { name: /code|رمز/i }).fill(code === "000000" ? "111111" : "000000");
    await page.locator("#password").fill("Nouveau-pass-2026");
    await page.getByRole("button", { name: /changer le mot de passe|change password|تغيير كلمة السر/i }).click();
    await expect(page.getByTestId("reset-code").getByRole("alert")).toBeVisible();
    await page.getByRole("textbox", { name: /code|رمز/i }).fill(code);
    await page.getByRole("button", { name: /changer le mot de passe|change password|تغيير كلمة السر/i }).click();
    await page.waitForURL((u) => u.pathname === "/onboarding" || u.pathname === "/dashboard");
    await page.context().clearCookies();
    await page.goto("/login");
    await page.locator("#email").fill(user.email);
    await page.locator("#password").fill("Nouveau-pass-2026");
    await page.locator("button[type=submit]").click();
    await page.waitForURL((u) => u.pathname === "/onboarding");
  } finally {
    await admin().auth.admin.deleteUser(user.id);
  }
});
