import { expect, test, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { admin, deleteUserAndMerchants, signInWithBusiness } from "./helpers";

/** Width and height of a PNG, read from its header. */
function pngSize(bytes: Buffer) {
  expect(bytes.subarray(1, 4).toString("latin1")).toBe("PNG");
  return [bytes.readUInt32BE(16), bytes.readUInt32BE(20)];
}

/** Reads the QR code of a picture as a phone would, with the scanner library the app itself uses (in a blank page). */
async function readQr(page: Page, picture: Buffer, type: "image/png" | "image/jpeg") {
  const reader = await page.context().newPage();
  try {
    await reader.setContent("<body></body>");
    await reader.addScriptTag({ path: "node_modules/qr-scanner/qr-scanner.legacy.min.js" });
    return await reader.evaluate(async (src) => {
      const img = new Image();
      img.src = src;
      await img.decode();
      const scanner = (window as unknown as { QrScanner: { scanImage(i: HTMLImageElement, o: { returnDetailedScanResult: true }): Promise<{ data: string }> } }).QrScanner;
      return (await scanner.scanImage(img, { returnDetailedScanResult: true })).data;
    }, `data:${type};base64,${picture.toString("base64")}`);
  } finally {
    await reader.close();
  }
}

async function download(page: Page, testId: string) {
  const [file] = await Promise.all([page.waitForEvent("download"), page.getByTestId(testId).click()]);
  return { name: file.suggestedFilename(), bytes: await readFile(await file.path()) };
}

test("the enrolment tab gives a counter poster to print, as an image and as a PDF (staff preview)", async ({ page }) => {
  test.setTimeout(120_000);
  // one business name per project: the two run at the same time
  const business = test.info().project.name === "mobile" ? "Comptoir Affiche" : "Café Affiche", slug = business === "Café Affiche" ? "cafe-affiche" : "comptoir-affiche";
  const user = await signInWithBusiness(page, business);
  try {
    await page.goto("/dashboard/programs");
    await page.getByRole("link", { name: /nouveau programme|new program/i }).first().click();
    await page.waitForURL(/programs\/new/);
    await page.waitForLoadState("load");
    await page.locator("#name").fill("Carte café");
    await page.locator("#stamps_required").fill("8");
    await page.locator("#reward_title").fill("Un café offert");
    await page.locator("form button[type=submit]").last().click();
    await page.waitForURL(/programs\/[0-9a-f-]{36}/);

    await page.goto(page.url().split("?")[0] + "?tab=enroll");
    const code = (await page.locator("text=/\\/join\\/[a-z0-9]{8}/").first().innerText()).match(/join\/([a-z0-9]{8})/)![1]!;
    // in preview: a business does not see the poster yet, its sign-up tab is as before
    await expect(page.getByTestId("qr-only").first()).toHaveText("PNG");
    await expect(page.getByTestId("affiche-open")).toHaveCount(0);
    // VAYRO staff do (deleted with the user at the end)
    await admin().from("platform_admins").insert({ user_id: user.id, role: "admin" });
    await page.reload();
    if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/affiche-${test.info().project.name}-tab.png` });
    await page.getByTestId("affiche-open").first().click();

    // the poster is drawn in the browser at print size (A5 at 300 dpi)
    const preview = page.getByTestId("affiche-preview");
    await expect(preview).toHaveAttribute("data-ready", "clair", { timeout: 30_000 });
    expect(await preview.evaluate((img: HTMLImageElement) => [img.naturalWidth, img.naturalHeight])).toEqual([1748, 2472]);
    if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/affiche-${test.info().project.name}-clair.png` });

    // another model, then without the Arabic line: each choice redraws the poster
    await page.getByTestId("affiche-model-carte").click();
    await expect(preview).toHaveAttribute("data-ready", "carte", { timeout: 30_000 });
    const withArabic = await preview.getAttribute("src");
    await page.getByTestId("affiche-arabic").click();
    await expect(preview).not.toHaveAttribute("src", withArabic!, { timeout: 30_000 });
    await expect(preview).toHaveAttribute("data-ready", "carte");
    if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/affiche-${test.info().project.name}-carte.png` });

    const image = await download(page, "affiche-image");
    expect(image.name).toBe(`affiche-${slug}-${code}.png`);
    expect(pngSize(image.bytes)).toEqual([1748, 2472]);
    // what matters most: a phone that scans the printed poster lands on this programme's sign-up page
    const link = new RegExp(`^https?://[^/]+/join/${code}$`);
    expect(await readQr(page, image.bytes, "image/png")).toMatch(link);

    const pdf = await download(page, "affiche-pdf");
    expect(pdf.name).toBe(`affiche-${slug}-${code}.pdf`);
    const text = pdf.bytes.toString("latin1");
    expect(text.startsWith("%PDF-1.4")).toBe(true);
    expect(text).toContain("/MediaBox [0 0 595.28 841.89]"); // one A4 page
    expect(text).toContain("/Width 2480 /Height 3507"); // 300 dpi
    expect(text).toContain("q 595.28 0 0 841.89 0.00 0.00 cm /Im0 Do Q"); // edge to edge
    expect(text.trimEnd().endsWith("%%EOF")).toBe(true);
    const picture = /\/Subtype \/Image [^>]*\/Length (\d+) >>\nstream\n/.exec(text)!;
    const jpeg = pdf.bytes.subarray(picture.index + picture[0].length, picture.index + picture[0].length + Number(picture[1]));
    expect(await readQr(page, jpeg, "image/jpeg")).toMatch(link);

    // the plain QR code is still there for those who only want the code
    await page.keyboard.press("Escape");
    await expect(preview).toBeHidden();
    const qr = await download(page, "qr-only");
    expect(qr.name).toBe(`qr-${slug}-${code}.png`);
  } finally {
    await deleteUserAndMerchants(user.id);
  }
});
