import { expect, test } from "@playwright/test";
import { admin, deleteUserAndMerchants, signInWithBusiness } from "./helpers";

const ip = () => `10.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`;

test("appointments: settings → customer request → merchant confirms → done adds a stamp", async ({ page, browser }, info) => {
  test.skip(info.project.name !== "desktop", "the customer phone is emulated inside the test");
  test.setTimeout(150_000);
  page.on("dialog", (d) => d.accept());
  const owner = await signInWithBusiness(page, "Salon Rendez-vous");
  try {
    await page.goto("/dashboard/programs/new");
    await page.locator("#name").fill("Carte beauté");
    await page.locator("#stamps_required").fill("8");
    await page.locator("#cooldown_minutes").fill("0");
    await page.locator("form button[type=submit]").last().click();
    await page.waitForURL(/programs\/[0-9a-f-]{36}/);

    // 1) merchant sets up booking (open every day, 1-hour slots every hour)
    await page.goto("/dashboard/appointments");
    await expect(page.getByText(/activez la prise de rendez-vous|turn on online booking/i)).toBeVisible();
    await page.goto("/dashboard/appointments/settings");
    await page.getByRole("checkbox", { name: /^(dimanche|sunday)$/i }).check();
    await page.locator("#b-slot").selectOption("60");
    await page.locator("#b-step").selectOption("60");
    await page.locator("#b-notice").selectOption("0");
    await page.locator("#b-packs").fill("Pack mariée\nPromo -30% ongles");
    await page.locator("form button[type=submit]").last().click();
    await expect(page.getByRole("status")).toBeVisible();
    await page.reload();
    const bookingUrl = (await page.getByTestId("booking-url").textContent())!.trim();
    const bookingPath = new URL(bookingUrl).pathname;

    // 2) a new customer requests tomorrow's first slot with a free-text note
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, locale: "fr-FR", extraHTTPHeaders: { "x-real-ip": ip() } });
    const customer = await ctx.newPage();
    customer.on("dialog", (d) => d.accept());
    await customer.goto(bookingPath);
    await customer.getByRole("radiogroup", { name: /jour|day/i }).getByRole("radio").nth(1).click();
    const firstSlot = customer.getByRole("radiogroup", { name: /heure|time/i }).getByRole("radio").first();
    await firstSlot.click();
    const slot = (await firstSlot.textContent())!.trim();
    await customer.getByRole("button", { name: "+ Pack mariée" }).click();
    await expect(customer.locator("#note")).toHaveValue("Pack mariée");
    await customer.locator("#first_name").fill("Rachida");
    const phone = `9${String(Date.now()).slice(-7)}`;
    await customer.locator("#phone").fill(phone);
    await customer.getByRole("button", { name: /envoyer la demande|send request/i }).click();
    await expect(customer.getByText(/demande envoyée|request sent/i)).toBeVisible();
    await customer.getByRole("link", { name: /voir ma carte|open my card/i }).click();
    await customer.waitForURL(/\/c\//);
    const cardUrl = customer.url();
    await expect(customer.getByTestId("my-appointments")).toContainText(/en attente|waiting/i);

    // 3) merchant sees the request, extends it to 2 hours with a message and confirms
    await page.goto("/dashboard/appointments");
    const pendingList = page.getByTestId("pending-list");
    await expect(pendingList).toContainText("Rachida");
    await expect(pendingList).toContainText("Pack mariée");
    await pendingList.getByRole("button", { name: /^(modifier|change)$/i }).click();
    await page.locator("#e-min").fill("120");
    await page.locator("#e-msg").fill("Prévoyez 2h 💅");
    await page.locator("[role=dialog] button[type=submit]").click();
    await expect(page.getByText(/rendez-vous confirmé|appointment confirmed/i).first()).toBeVisible();
    await customer.goto(cardUrl);
    await expect(customer.getByTestId("my-appointments")).toContainText(/confirmé|confirmed/i);
    await expect(customer.getByTestId("my-appointments")).toContainText("Prévoyez 2h 💅");

    // the 2-hour appointment now hides the next slot for new customers (capacity 1)
    const [h] = slot.split(":").map(Number) as [number];
    const next = `${String(h + 1).padStart(2, "0")}:00`;
    const other = await ctx.newPage();
    await other.goto(bookingPath);
    await other.getByRole("radiogroup", { name: /jour|day/i }).getByRole("radio").nth(1).click();
    await expect(other.getByRole("radiogroup", { name: /heure|time/i }).getByRole("radio").first()).toBeVisible();
    await expect(other.getByRole("radio", { name: slot, exact: true })).toHaveCount(0);
    await expect(other.getByRole("radio", { name: next, exact: true })).toHaveCount(0);

    // 4) done → stamp + amount on the customer
    await page.reload();
    await page.getByTestId("appointment").filter({ hasText: "Rachida" }).getByRole("button", { name: /^(terminé|done)$/i }).click();
    await page.locator("#c-amount").fill("85");
    await page.locator("[role=dialog] button[type=submit]").click();
    await expect(page.getByText(/tampon ajouté|stamp added/i)).toBeVisible();
    const { data: cust } = await admin().from("customers").select("id, total_spent_millimes").eq("phone", `+216${phone}`).single();
    expect(cust?.total_spent_millimes).toBe(85000);
    const { data: card } = await admin().from("loyalty_cards").select("balance").eq("customer_id", cust!.id).single();
    expect(card?.balance).toBe(1);

    // 5) returning customer books from the card (no form to fill) and cancels
    await customer.goto(cardUrl);
    await customer.getByRole("link", { name: /réserver|book/i }).click();
    await expect(customer.getByText(/bonjour rachida|hi rachida/i)).toBeVisible();
    await customer.getByRole("radiogroup", { name: /jour|day/i }).getByRole("radio").nth(2).click();
    await customer.getByRole("radiogroup", { name: /heure|time/i }).getByRole("radio").first().click();
    await customer.locator("#note").fill("Brushing");
    await customer.getByRole("button", { name: /envoyer la demande|send request/i }).click();
    await expect(customer.getByText(/demande envoyée|request sent/i)).toBeVisible();
    await customer.goto(cardUrl);
    await expect(customer.getByTestId("my-appointments")).toContainText("Brushing");
    await customer.getByTestId("my-appointments").getByRole("button", { name: /annuler|cancel/i }).click();
    await expect(customer.getByTestId("my-appointments")).not.toContainText("Brushing");

    // 6) blocking a whole day removes its slots
    await page.goto("/dashboard/appointments");
    await page.getByRole("button", { name: /bloquer un créneau|block time/i }).click();
    const day3 = await page.locator("#b-day").inputValue();
    const [y, mo, d] = day3.split("-").map(Number) as [number, number, number];
    await page.locator("#b-day").fill(new Date(Date.UTC(y, mo - 1, d + 3)).toISOString().slice(0, 10));
    await page.locator("#b-from").fill("00:00");
    await page.locator("#b-to").fill("23:59");
    await page.locator("[role=dialog] button[type=submit]").click();
    await expect(page.getByText(/créneau bloqué|time blocked/i).first()).toBeVisible();
    await other.goto(bookingPath);
    await other.getByRole("radiogroup", { name: /jour|day/i }).getByRole("radio").nth(3).click();
    await expect(other.getByText(/plus de créneau libre|no free slot/i)).toBeVisible();
    await ctx.close();
  } finally {
    await deleteUserAndMerchants(owner.id);
  }
});
