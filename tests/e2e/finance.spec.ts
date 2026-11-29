import { expect, test } from "@playwright/test";
import { deleteUserAndMerchants, signInWithBusiness } from "./helpers";

// 1×1 PNG
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");

test("finance: owner records income and an unpaid bill with its invoice, marks it paid, exports for the accountant", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "one run is enough");
  test.setTimeout(120_000);
  page.on("dialog", (d) => d.accept());
  const owner = await signInWithBusiness(page, "Salon Compta");
  try {
    await page.goto("/dashboard");
    await page.getByRole("link", { name: /comptabilité|accounting/i }).first().click();
    await page.waitForURL(/\/dashboard\/finance/);

    // income 120 TND
    await page.getByRole("button", { name: /^(\+?\s*)?(recette|income)$/i }).click();
    await page.locator("#f-amount").fill("120");
    await page.locator("#f-label").fill("Vente sans carte");
    await page.locator("[role=dialog] button[type=submit]").click();
    await expect(page.getByTestId("kpi-income")).toContainText(/120[.,]000/);

    // expense 50 TND, rent, not paid yet, with the invoice photo
    await page.getByRole("button", { name: /^(dépense|expense)$/i }).click();
    await page.locator("#f-amount").fill("50,5");
    await page.locator("#f-cat").selectOption("rent");
    await page.getByLabel(/pas encore payée|not paid yet/i).check();
    await page.getByTestId("invoice-input").setInputFiles({ name: "facture.png", mimeType: "image/png", buffer: PNG });
    await expect(page.getByText(/facture jointe|invoice attached/i)).toBeVisible();
    await page.locator("[role=dialog] button[type=submit]").click();
    await expect(page.getByTestId("kpi-expense")).toContainText(/50[.,]500/);
    await expect(page.getByTestId("kpi-profit")).toContainText(/69[.,]500/);
    await expect(page.getByTestId("unpaid-list")).toBeVisible();

    // the invoice opens through a short-lived private link
    const [popup] = await Promise.all([page.waitForEvent("popup"), page.getByRole("button", { name: /voir la facture|view invoice/i }).click()]);
    expect(popup.url()).toMatch(/finance-docs.*token=/);
    await popup.close();

    // mark as paid
    await page.getByTestId("unpaid-list").getByRole("button", { name: /payée|paid/i }).click();
    await expect(page.getByTestId("unpaid-list")).toHaveCount(0);
    await expect(page.getByTestId("kpi-unpaid")).toContainText(/0[.,]000/);

    // monthly expense
    await page.getByRole("button", { name: /dépense mensuelle|monthly expense/i }).click();
    await page.locator("#r-label").fill("STEG");
    await page.locator("#r-amount").fill("30");
    await page.locator("#r-cat").selectOption("utilities");
    await page.locator("[role=dialog] button[type=submit]").click();
    await expect(page.getByText("STEG")).toBeVisible();

    // export for the accountant
    const month = new Date().toISOString().slice(0, 7);
    const csv = await (await page.request.get(`/dashboard/finance/export?m=${month}`)).text();
    expect(csv).toContain("Vente sans carte");
    expect(csv).toContain("Loyer");
    expect(csv).toContain("-50,500");
  } finally {
    await deleteUserAndMerchants(owner.id);
  }
});

test("staff & salaries: add an employee, give an advance, pay the rest of the month", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "one run is enough");
  test.setTimeout(90_000);
  const owner = await signInWithBusiness(page, "Salon Salaires");
  try {
    await page.goto("/dashboard/finance");
    await page.getByRole("link", { name: /employés & salaires|staff & salaries/i }).click();
    await page.waitForURL(/\/finance\/staff/);
    await page.getByRole("button", { name: /ajouter un employé|add employee/i }).first().click();
    await page.locator("#s-name").fill("Nadia Ben Ali");
    await page.locator("#s-job").fill("Coiffeuse");
    await page.locator("#s-salary").fill("900");
    await page.locator("#s-payday").fill("5");
    const month = new Date().toISOString().slice(0, 7);
    await page.locator("#s-start").fill(`${month}-01`);
    await page.locator("[role=dialog] button[type=submit]").click();
    const card = page.getByTestId("staff-card").filter({ hasText: "Nadia Ben Ali" });
    await expect(card).toBeVisible();
    await expect(page.getByTestId("left-to-pay")).toContainText(/900[.,]000/);

    await card.getByRole("button", { name: /donner une avance|give an advance/i }).click();
    await page.locator("#a-amount").fill("200");
    await page.locator("[role=dialog] button[type=submit]").click();
    await expect(page.getByTestId("left-to-pay")).toContainText(/700[.,]000/);

    await card.getByRole("button", { name: /payer le salaire|pay salary/i }).click();
    await expect(page.locator("#p-amount")).toHaveValue("700");
    await page.locator("[role=dialog] button[type=submit]").click();
    await expect(page.getByTestId("left-to-pay")).toContainText(/0[.,]000/);
    await expect(card).toContainText(/payé|paid/i);

    // both payments are salary expenses in the books
    await page.getByRole("navigation", { name: /^(comptabilité|accounting)$/i }).getByRole("link", { name: /vue d.ensemble|overview/i }).click();
    await expect(page.getByTestId("kpi-expense")).toContainText(/900[.,]000/);
  } finally {
    await deleteUserAndMerchants(owner.id);
  }
});
