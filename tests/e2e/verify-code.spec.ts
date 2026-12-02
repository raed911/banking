import { expect, test } from "@playwright/test";
import { admin } from "./helpers";

test("sign-up confirmation by 6-digit code: wrong code refused, right code opens the account", async ({ page }) => {
  const email = `code-${Date.now()}-${Math.random().toString(36).slice(2, 6)}@test.vayro.app`;
  // the same code Supabase puts in the email (generated here so no real email goes to a test address)
  const { data, error } = await admin().auth.admin.generateLink({ type: "signup", email, password: "Vayro-test-2026" });
  expect(error).toBeNull();
  const code = data.properties!.email_otp;
  expect(code).toMatch(/^\d{6}$/);
  try {
    await page.goto(`/verify-email?email=${encodeURIComponent(email)}&next=/onboarding`);
    await expect(page.getByTestId("verify-code")).toContainText(email);
    const wrong = code === "000000" ? "111111" : "000000";
    await page.getByRole("textbox", { name: /code|رمز/i }).fill(wrong);
    await page.getByRole("button", { name: /^(confirmer|confirm|تأكيد)$/i }).click();
    await expect(page.getByTestId("verify-code").getByRole("alert")).toContainText(/incorrect|wrong|خاطئ|expiré|expired/i);
    await page.getByRole("textbox", { name: /code|رمز/i }).fill(code);
    await page.getByRole("button", { name: /^(confirmer|confirm|تأكيد)$/i }).click();
    await page.waitForURL((u) => u.pathname === "/onboarding");
    const { data: u } = await admin().auth.admin.getUserById(data.user!.id);
    expect(u.user?.email_confirmed_at).toBeTruthy();
  } finally {
    await admin().auth.admin.deleteUser(data.user!.id);
  }
});
