import { expect, test } from "./fixtures.ts";

test("сайт можно установить как приложение", async ({ anonymous: page, user: _user }) => {
  await page.goto("/settings");
  // Требования проверяет сам Chromium; тестовое окно всегда приватное, это единственная допустимая помеха.
  const browser = await page.context().newCDPSession(page);
  const manifest = await browser.send("Page.getAppManifest");
  expect(manifest.errors).toEqual([]);
  expect(JSON.parse(manifest.data!)).toMatchObject({ name: "MeMento", display: "standalone" });
  const { installabilityErrors } = await browser.send("Page.getInstallabilityErrors");
  expect(installabilityErrors.map((e) => e.errorId).filter((id) => id !== "in-incognito")).toEqual([]);
  for (const icon of ["icon-192.png", "icon-512.png", "icon-maskable.png", "apple-touch-icon.png"])
    expect((await page.request.get(`/${icon}`)).headers()["content-type"]).toBe("image/png");

  await expect(page.getByText("«На экран „Домой“»")).toBeVisible();
  await page.evaluate(() => {
    const offer = Object.assign(new Event("beforeinstallprompt", { cancelable: true }), {
      prompt: () => {
        document.body.dataset.prompted = "yes";
        return Promise.resolve({ outcome: "accepted" });
      },
    });
    window.dispatchEvent(offer);
  });
  await page.getByRole("button", { name: "Установить" }).click();
  await expect(page.locator("body")).toHaveAttribute("data-prompted", "yes");
  await page.evaluate(() => window.dispatchEvent(new Event("appinstalled")));
  await expect(page.getByText("уже стоит на этом устройстве")).toBeVisible();
});

test("цвет рамки окна следует за выбранной темой", async ({ anonymous: page, user: _user }) => {
  await page.goto("/settings");
  const colors = () =>
    page.locator('meta[name="theme-color"]').evaluateAll((all) => all.map((m) => m.getAttribute("content")));
  expect(await colors()).toEqual(["#fbf6ea", "#100904"]);
  await page.getByRole("radio", { name: "Тёмная" }).check();
  await expect.poll(colors).toEqual(["#100904", "#100904"]);
  await page.reload();
  expect(await colors()).toEqual(["#100904", "#100904"]);
  await page.getByRole("radio", { name: "Как в системе" }).check();
  await expect.poll(colors).toEqual(["#fbf6ea", "#100904"]);
});
