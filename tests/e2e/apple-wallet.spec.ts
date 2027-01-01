import { expect, test } from "@playwright/test";
import forge from "node-forge";
import { admin, deleteUserAndMerchants, signInWithBusiness } from "./helpers";

/** Mini zip reader for STORE entries (what VAYRO produces). */
function unzip(buf: Buffer) {
  const out = new Map<string, Buffer>();
  let p = 0;
  while (buf.readUInt32LE(p) === 0x04034b50) {
    const size = buf.readUInt32LE(p + 18), nameLen = buf.readUInt16LE(p + 26), extra = buf.readUInt16LE(p + 28);
    const name = buf.subarray(p + 30, p + 30 + nameLen).toString();
    const start = p + 30 + nameLen + extra;
    out.set(name, buf.subarray(start, start + size));
    p = start + size;
  }
  return out;
}

const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";

test("Apple Wallet: certificate assistant → pass download → device registration → updates", async ({ page, browser, request }, info) => {
  test.skip(info.project.name !== "desktop", "one run is enough (shared merchant-level credentials)");
  test.setTimeout(150_000);
  const owner = await signInWithBusiness(page, "Café Apple");
  await admin().from("platform_admins").insert({ user_id: owner.id, role: "admin" }); // merchant-level Wallet accounts: VAYRO staff only
  try {
    // 1) a stamp program
    await page.goto("/dashboard/programs/new");
    await page.locator("#name").fill("Carte Apple");
    await page.locator("#stamps_required").fill("5");
    await page.locator("#reward_title").fill("Café offert");
    await page.locator("#cooldown_minutes").fill("0");
    await page.locator("form button[type=submit]").last().click();
    await page.waitForURL(/programs\/[0-9a-f-]{36}/);
    await page.goto(page.url().split("?")[0] + "?tab=enroll");
    const enrollTab = page.url();
    const joinPath = (await page.locator("text=/\\/join\\/[a-z0-9]{8}/").first().textContent())!.match(/\/join\/[a-z0-9]{8}/)![0];

    // 2) certificate assistant: VAYRO generates the CSR, "Apple" signs it, the .cer is imported
    await page.goto("/dashboard/integrations");
    const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: /fichier pour apple|file for apple/i }).click()]);
    expect(download.suggestedFilename()).toBe("VAYRO.certSigningRequest");
    const csr = forge.pki.certificationRequestFromPem((await (await download.createReadStream()).toArray()).join(""));
    expect(csr.verify()).toBe(true);
    const ca = forge.pki.rsa.generateKeyPair(1024);
    const cert = forge.pki.createCertificate();
    cert.publicKey = csr.publicKey!; cert.serialNumber = "0b";
    cert.validity.notBefore = new Date(Date.now() - 1000); cert.validity.notAfter = new Date(Date.now() + 365 * 86400000);
    cert.setSubject([{ type: "0.9.2342.19200300.100.1.1", value: "pass.app.vayro.e2e" }, { name: "commonName", value: "Pass Type ID: pass.app.vayro.e2e" }, { shortName: "OU", value: "E2ETEAM123" }]);
    cert.setIssuer([{ name: "commonName", value: "Apple Worldwide Developer Relations Certification Authority" }]);
    cert.sign(ca.privateKey, forge.md.sha256.create());
    const der = Buffer.from(forge.asn1.toDer(forge.pki.certificateToAsn1(cert)).getBytes(), "binary");
    await page.locator("#a-cert").setInputFiles({ name: "pass.cer", mimeType: "application/pkix-cert", buffer: der });
    await expect(page.locator("#a-team")).toHaveValue("E2ETEAM123");
    await expect(page.locator("#a-pass")).toHaveValue("pass.app.vayro.e2e");
    const appleForm = page.locator("form").nth(1);
    await appleForm.locator("button[type=submit]").click();
    await expect(page.getByText(/valide jusqu|valid until/i)).toBeVisible();
    await page.getByRole("button", { name: /tester la connexion|test connection/i }).last().click();
    await expect(page.getByText(/^Connecté$|^Connected$/).first()).toBeVisible({ timeout: 20_000 });

    // 3) customer on an iPhone sees "Add to Apple Wallet" and gets a signed .pkpass
    const phoneCtx = await browser.newContext({ userAgent: IPHONE, viewport: { width: 390, height: 844 }, isMobile: true, extraHTTPHeaders: { "x-real-ip": `10.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}` } });
    const customer = await phoneCtx.newPage();
    await customer.goto(joinPath);
    await customer.locator("#first_name").fill("Lina");
    const phone = `5${String(Date.now()).slice(-7)}`;
    await customer.locator("#phone").fill(phone);
    await customer.locator("input[name=consent]").check();
    await customer.locator("form button[type=submit]").click();
    await customer.waitForURL(/\/c\/[A-Za-z0-9_-]{24,}/);
    const addApple = customer.getByRole("link", { name: /apple wallet/i });
    await expect(addApple).toBeVisible();
    await expect(customer.getByRole("link", { name: /google wallet/i })).toHaveCount(0);
    const res = await customer.request.get((await addApple.getAttribute("href"))!);
    expect(res.status()).toBe(200);
    expect(res.headers()["content-type"]).toBe("application/vnd.apple.pkpass");
    const files = unzip(Buffer.from(await res.body()));
    for (const f of ["pass.json", "manifest.json", "signature", "icon.png", "icon@2x.png", "strip.png", "strip@2x.png"]) expect(files.has(f), f).toBe(true);
    const pass = JSON.parse(files.get("pass.json")!.toString());
    expect(pass).toMatchObject({ passTypeIdentifier: "pass.app.vayro.e2e", teamIdentifier: "E2ETEAM123", organizationName: "Café Apple" });
    expect(pass.storeCard.headerFields[0].value).toBe("0 / 5");
    const serial: string = pass.serialNumber;
    const auth = { authorization: `ApplePass ${pass.authenticationToken}` };
    const ws = `/api/wallet/apple/ws/v1`;
    const device = `e2edevice${Date.now()}`;

    // 4) PassKit web service: auth, registration, update list, pass fetch, unregister
    expect((await request.post(`${ws}/devices/${device}/registrations/pass.app.vayro.e2e/${serial}`, { headers: { authorization: "ApplePass wrong-token-000000" }, data: { pushToken: "a".repeat(64) } })).status()).toBe(401);
    expect((await request.post(`${ws}/devices/${device}/registrations/pass.app.vayro.e2e/${serial}`, { headers: auth, data: { pushToken: "a".repeat(64) } })).status()).toBe(201);
    expect((await request.post(`${ws}/devices/${device}/registrations/pass.app.vayro.e2e/${serial}`, { headers: auth, data: { pushToken: "b".repeat(64) } })).status()).toBe(200);
    const list1 = await request.get(`${ws}/devices/${device}/registrations/pass.app.vayro.e2e`);
    expect(list1.status()).toBe(200);
    const body1 = await list1.json();
    expect(body1.serialNumbers).toEqual([serial]);
    expect((await request.get(`${ws}/devices/${device}/registrations/pass.app.vayro.e2e?passesUpdatedSince=${body1.lastUpdated}`)).status()).toBe(204);

    // staff adds a stamp → the pass is marked updated (the APNs push itself only reaches real devices)
    await page.goto("/scan");
    await page.getByRole("button", { name: /saisie manuelle|manual entry/i }).click();
    await page.locator("input[placeholder='AB23CD45EF']").fill(phone);
    await page.getByRole("button", { name: /rechercher|search/i }).click();
    await page.getByRole("button", { name: /\+1 (tampon|stamp)/i }).click();
    await expect(page.getByText(/\+1 ajouté|\+1 added/)).toBeVisible();
    await expect.poll(async () => (await request.get(`${ws}/devices/${device}/registrations/pass.app.vayro.e2e?passesUpdatedSince=${body1.lastUpdated}`)).status(), { timeout: 30_000 }).toBe(200);

    // the stamp can mark the pass updated twice in a row (immediate push + queue worker): retry until the 304 holds
    await expect(async () => {
      const fresh = await request.get(`${ws}/passes/pass.app.vayro.e2e/${serial}`, { headers: auth });
      expect(fresh.status()).toBe(200);
      const freshPass = JSON.parse(unzip(Buffer.from(await fresh.body())).get("pass.json")!.toString());
      expect(freshPass.storeCard.headerFields[0].value).toBe("1 / 5");
      expect((await request.get(`${ws}/passes/pass.app.vayro.e2e/${serial}`, { headers: { ...auth, "if-modified-since": fresh.headers()["last-modified"]! } })).status()).toBe(304);
    }).toPass({ timeout: 20_000 });
    expect((await request.get(`${ws}/passes/pass.app.vayro.e2e/${serial}`)).status()).toBe(401);

    expect((await request.delete(`${ws}/devices/${device}/registrations/pass.app.vayro.e2e/${serial}`, { headers: auth })).status()).toBe(200);
    const { data: row } = await admin().from("wallet_passes").select("removed_at, installed_at").eq("serial_number", serial).eq("platform", "apple").single();
    expect(row?.installed_at).toBeTruthy();
    expect(row?.removed_at).toBeTruthy();
    expect((await request.post(`${ws}/log`, { data: { logs: ["e2e log line"] } })).status()).toBe(200);

    // 4b) the merchant's own pass ("Sur mon téléphone"): the card without stamps, whose QR is the enrolment link
    const code = joinPath.split("/").pop()!;
    const ownerPhone = await browser.newContext({ userAgent: IPHONE, viewport: { width: 390, height: 844 }, isMobile: true, storageState: await page.context().storageState() });
    const mine = await ownerPhone.newPage();
    await mine.goto(enrollTab);
    await mine.getByTestId("enroll-pass-open").first().click();
    const preview = mine.getByTestId("enroll-pass-preview");
    await expect(preview).toContainText(/5 (tampons|stamps) = Café offert/);
    await expect(preview).toContainText("Comptoir");
    await expect.poll(() => mine.getByTestId("enroll-pass-strip").evaluate((i: HTMLImageElement) => i.naturalWidth)).toBe(1125);
    const addMine = mine.getByTestId("enroll-pass-apple");
    await expect(addMine).toBeVisible();
    await expect(mine.getByTestId("enroll-pass-google")).toHaveCount(0);
    await expect(mine.getByTestId("enroll-pass-qr")).toHaveCount(0);
    if (process.env.SHOT_DIR) await mine.screenshot({ path: `${process.env.SHOT_DIR}/enroll-pass-iphone.png` });
    const mres = await mine.request.get((await addMine.getAttribute("href"))!);
    expect(mres.status()).toBe(200);
    expect(mres.headers()["content-type"]).toBe("application/vnd.apple.pkpass");
    const mfiles = unzip(Buffer.from(await mres.body()));
    for (const f of ["pass.json", "manifest.json", "signature", "icon.png", "icon@2x.png", "icon@3x.png", "strip.png", "strip@2x.png", "strip@3x.png"]) expect(mfiles.has(f), f).toBe(true);
    // Apple refuses a pass whose manifest misses a file
    expect(Object.keys(JSON.parse(mfiles.get("manifest.json")!.toString())).sort()).toEqual([...mfiles.keys()].filter((f) => f !== "manifest.json" && f !== "signature").sort());
    const mpass = JSON.parse(mfiles.get("pass.json")!.toString());
    expect(mpass).toMatchObject({ passTypeIdentifier: "pass.app.vayro.e2e", teamIdentifier: "E2ETEAM123", organizationName: "Café Apple", serialNumber: `join-${code}` });
    expect(mpass.barcodes[0].format).toBe("PKBarcodeFormatQR");
    expect(mpass.barcodes[0].message).toMatch(new RegExp(`^https?://[^/]+${joinPath}$`));
    expect(mpass.storeCard.headerFields).toEqual([{ key: "kind", label: expect.stringMatching(/^(Inscription|Sign-up)$/), value: "Comptoir" }]);
    expect(mpass.storeCard.primaryFields).toEqual([]);
    expect(mpass.webServiceURL).toBeUndefined();
    // the QR on the pass is the sign-up page a customer's camera opens
    const newcomer = await browser.newContext({ userAgent: IPHONE, viewport: { width: 390, height: 844 }, isMobile: true });
    const scanned = await newcomer.newPage();
    await scanned.goto(new URL(mpass.barcodes[0].message).pathname);
    await expect(scanned.locator("#first_name")).toBeVisible();
    await newcomer.close();
    // it is not a customer's card: nothing is recorded with the Wallet passes
    const { count: recorded } = await admin().from("wallet_passes").select("id", { count: "exact", head: true }).eq("serial_number", `join-${code}`);
    expect(recorded).toBe(0);
    // on a computer the dialog shows a QR for the phone, which is sent to its own Wallet
    const desk = await page.context().newPage(); // `page` stays on the scanner for the next step
    await desk.goto(enrollTab);
    await desk.getByTestId("enroll-pass-open").first().click();
    await expect(desk.getByTestId("enroll-pass-qr")).toBeVisible();
    await expect(desk.getByTestId("enroll-pass-apple")).toHaveCount(0);
    await desk.close();
    const toApple = await mine.request.get(`/api/wallet/enroll/${code}`, { maxRedirects: 0 });
    expect(toApple.status()).toBe(302);
    expect(toApple.headers().location).toMatch(new RegExp(`/api/wallet/apple/enroll/${code}$`));
    const toGoogle = await request.get(`/api/wallet/enroll/${code}`, { maxRedirects: 0, headers: { "user-agent": "Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Mobile Safari/537.36" } });
    expect(toGoogle.headers().location).toMatch(new RegExp(`/api/wallet/google/enroll/${code}$`));
    // a link that is switched off gives no pass and no strip
    await admin().from("enrollment_links").update({ is_active: false }).eq("code", code);
    expect((await mine.request.get(`/api/wallet/apple/enroll/${code}`)).status()).toBe(404);
    expect((await mine.request.get(`/api/wallet/enroll-image/${code}`)).status()).toBe(404);
    await admin().from("enrollment_links").update({ is_active: true }).eq("code", code);
    await ownerPhone.close();

    // 5) Wallet coupon: staff gives a coupon at the scanner → its own pass (style "coupon") → used once → voided
    const { data: mem } = await admin().from("merchant_members").select("merchant_id").eq("user_id", owner.id).single();
    await admin().from("coupons").insert({ merchant_id: mem!.merchant_id, name: "Bienvenue", code: "BIENVENUE", kind: "percent", value: 20, status: "active", terms: "Hors promotions" });
    await page.getByRole("button", { name: /offrir un coupon|give a coupon/i }).click();
    await expect(page.getByRole("combobox", { name: /choisir un coupon|choose a coupon/i })).toContainText("-20% · Bienvenue");
    await page.getByRole("button", { name: /offrir le coupon|give the coupon/i }).click();
    await expect(page.getByTestId("gift-done")).toContainText(/Lina/);
    const { data: issued } = await admin().from("issued_coupons").select("serial, public_token, status, expires_at").eq("merchant_id", mem!.merchant_id).single();
    expect(issued!.status).toBe("active");
    expect(Date.parse(issued!.expires_at!) - Date.now()).toBeGreaterThan(29 * 86400000);

    await customer.goto(`/k/${issued!.public_token}`);
    await expect(customer.getByTestId("coupon-ticket")).toContainText("-20%");
    await expect(customer.getByTestId("coupon-ticket")).toContainText(/NOUVEAU|NEW/);
    const addCoupon = customer.getByRole("link", { name: /apple wallet/i });
    const cres = await customer.request.get((await addCoupon.getAttribute("href"))!);
    expect(cres.headers()["content-type"]).toBe("application/vnd.apple.pkpass");
    const cfiles = unzip(Buffer.from(await cres.body()));
    for (const f of ["pass.json", "strip.png", "strip@3x.png", "signature"]) expect(cfiles.has(f), f).toBe(true);
    const cpass = JSON.parse(cfiles.get("pass.json")!.toString());
    expect(cpass.coupon).toBeDefined();
    expect(cpass.barcodes[0].message).toBe(`VYC.${issued!.serial}`);
    expect(cpass.expirationDate).toBeTruthy();
    expect(cpass.voided).toBeUndefined();
    // the loyalty card lists the coupon (back of the pass + web card page)
    const withCoupon = JSON.parse(unzip(Buffer.from(await (await request.get(`${ws}/passes/pass.app.vayro.e2e/${serial}`, { headers: auth })).body())).get("pass.json")!.toString());
    expect(withCoupon.storeCard.backFields.find((f: { key: string }) => f.key === "coupons")?.value).toBe("-20% · Bienvenue");
    await customer.goBack();
    await customer.reload();
    await expect(customer.getByTestId("my-coupons")).toContainText("Bienvenue");

    // staff types the coupon number (same as scanning it) → used; a second time is refused
    await page.getByRole("button", { name: /scanner le client suivant|scan next/i }).click();
    await page.getByRole("button", { name: /coupon sans carte|coupon without card/i }).click();
    await page.getByRole("textbox", { name: /coupon/i }).fill(issued!.serial);
    await page.getByRole("button", { name: /^(appliquer|apply)$/i }).click();
    await expect(page.getByText(/coupon appliqué : bienvenue|coupon applied: bienvenue/i)).toBeVisible();
    await page.getByRole("textbox", { name: /coupon/i }).fill(issued!.serial);
    await page.getByRole("button", { name: /^(appliquer|apply)$/i }).click();
    await expect(page.getByText(/déjà utilisé|already used/i)).toBeVisible();
    const { data: usedRow } = await admin().from("issued_coupons").select("status").eq("serial", issued!.serial).single();
    expect(usedRow!.status).toBe("used");
    const voided = JSON.parse(unzip(Buffer.from(await (await request.get(`${ws}/passes/pass.app.vayro.e2e/${issued!.serial}`, { headers: { authorization: `ApplePass ${cpass.authenticationToken}` } })).body())).get("pass.json")!.toString());
    expect(voided.voided).toBe(true);
    await customer.goto(`/k/${issued!.public_token}`);
    await expect(customer.getByTestId("coupon-ticket")).toContainText(/utilisé|used/i);
    await phoneCtx.close();
  } finally {
    await deleteUserAndMerchants(owner.id);
  }
});
