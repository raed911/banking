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
    // the same figures for today and this week
    await page.getByRole("tab", { name: /^(jour|day)$/i }).click();
    await expect(page).toHaveURL(/p=day/);
    await expect(page.getByTestId("kpi-income")).toContainText(/120[.,]000/);
    await page.getByRole("link", { name: /précédent|previous/i }).first().click();
    await expect(page.getByTestId("kpi-income")).toContainText(/^0[.,]000/);
    // custom range: from yesterday to today
    await page.getByRole("tab", { name: /personnalisé|custom/i }).click();
    const today = new Date().toISOString().slice(0, 10);
    const yesterday = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
    await page.getByLabel(/^(du|from)$/i).fill(yesterday);
    await page.getByLabel(/^(au|to)$/i).fill(today);
    await page.getByRole("button", { name: /afficher|show/i }).click();
    await expect(page).toHaveURL(/p=custom/);
    await expect(page.getByTestId("kpi-income")).toContainText(/120[.,]000/);
    await page.getByRole("tab", { name: /^(semaine|week)$/i }).click();
    await expect(page.getByTestId("kpi-income")).toContainText(/120[.,]000/);
    await page.getByRole("tab", { name: /^(mois|month)$/i }).click();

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

test("sales & stock: product, sale with stock check, printable invoice, restock to pay, equipment", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "one run is enough");
  test.setTimeout(120_000);
  page.on("dialog", (d) => d.accept());
  const owner = await signInWithBusiness(page, "Salon Produits");
  try {
    await page.goto("/dashboard/finance/sales?view=products");
    await page.getByRole("button", { name: /nouveau produit|new product/i }).click();
    await page.locator("#pr-name").fill("Shampoing kératine");
    await page.locator("#pr-buy").fill("12");
    await page.locator("#pr-sell").fill("25");
    await page.locator("#pr-low").fill("2");
    await page.locator("#pr-initial").fill("4");
    await page.locator("[role=dialog] button[type=submit]").click();
    await expect(page.getByTestId("products-list")).toContainText("Shampoing kératine");
    await expect(page.getByTestId("stock").first()).toContainText("4");

    // sale of 3 → stock 1 (low stock warning), income in the books
    await page.getByRole("button", { name: /nouvelle vente|new sale/i }).click();
    const plus = page.getByRole("button", { name: /plus de shampoing|more shampoing/i });
    await plus.click(); await plus.click(); await plus.click();
    await expect(plus).toBeEnabled();
    await plus.click();
    await expect(plus).toBeDisabled(); // can't add more than the 4 in stock
    await page.getByRole("button", { name: /moins de shampoing|fewer shampoing/i }).click();
    await page.locator("#sale-name").fill("Mme Ben Salah");
    await expect(page.getByTestId("sale-total")).toContainText(/75[.,]000/);
    await page.getByRole("button", { name: /valider la vente|confirm sale/i }).click();
    await expect(page.getByText(/vente V-\d{4}-0001 enregistrée|sale V-\d{4}-0001 recorded/i)).toBeVisible();
    await page.goto("/dashboard/finance/sales?view=products");
    await expect(page.getByTestId("stock").first()).toContainText("1");
    await expect(page.getByTestId("low-stock")).toContainText("Shampoing kératine");

    // printable invoice with its own number
    await page.goto("/dashboard/finance/sales");
    const invoiceHref = await page.getByTestId("sales-list").getByRole("link", { name: /facture|invoice/i }).getAttribute("href");
    await page.goto(invoiceHref!);
    await expect(page.getByTestId("invoice-number")).toHaveText(/^F-\d{4}-0001$/);
    await expect(page.getByTestId("invoice-total")).toContainText(/75[.,]000/);
    await expect(page.getByText("Mme Ben Salah")).toBeVisible();

    // restock 10 at 11 TND, not paid yet → stock 11 and an unpaid supplier bill of 110
    await page.goto("/dashboard/finance/sales?view=products");
    await page.getByRole("button", { name: /^(\+?\s*)?(réappro|restock)$/i }).click();
    await page.locator("#rs-qty").fill("10");
    await page.locator("#rs-cost").fill("11");
    await page.getByLabel(/pas encore payé|not paid yet/i).check();
    await page.locator("[role=dialog] button[type=submit]").click();
    await expect(page.getByTestId("stock").first()).toContainText("11");
    await page.goto("/dashboard/finance");
    await expect(page.getByTestId("kpi-income")).toContainText(/75[.,]000/);
    await expect(page.getByTestId("kpi-unpaid")).toContainText(/110[.,]000/);

    // equipment booked as an expense
    await page.goto("/dashboard/finance/equipment");
    await page.getByRole("button", { name: /ajouter du matériel|add equipment/i }).first().click();
    await page.locator("#eq-name").fill("Fauteuil de coiffure");
    await page.locator("#eq-price").fill("450");
    await page.locator("[role=dialog] button[type=submit]").click();
    await expect(page.getByTestId("equipment-list")).toContainText("Fauteuil de coiffure");
    await page.goto("/dashboard/finance");
    await expect(page.getByTestId("kpi-expense")).toContainText(/560[.,]000/);
  } finally {
    await deleteUserAndMerchants(owner.id);
  }
});
