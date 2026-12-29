import { expect, seed, test } from "./fixtures.ts";

test("первая полоса: слоган в три строки, кот не лежит на категориях", async ({ anonymous: page, user: _user }) => {
  await page.goto("/");
  const slogan = page.getByRole("heading", { level: 1 });
  const cat = page.locator("main img").nth(1);
  const categories = page.getByRole("list", { name: "Найти в каталогах по категории" });
  await expect(categories).toBeVisible();
  await expect(slogan).toHaveText(/Помни\sо\s*каждом\s*впечатлении/);

  for (const width of [320, 390, 767, 768, 1024, 1280, 1920]) {
    await page.setViewportSize({ width, height: 800 });
    const { lines, overflow } = await slogan.evaluate((h) => {
      const range = document.createRange();
      range.selectNodeContents(h);
      const box = h.getBoundingClientRect();
      return {
        lines: Math.round(box.height / parseFloat(getComputedStyle(h).lineHeight)),
        overflow: range.getBoundingClientRect().width - box.width,
      };
    });
    expect.soft(lines, `строк в слогане, ${width}px`).toBe(3);
    expect.soft(overflow, `слоган шире колонки, ${width}px`).toBeLessThanOrEqual(0);

    const [a, b] = [(await cat.boundingBox())!, (await categories.boundingBox())!];
    const apart = a.x + a.width <= b.x + 1 || a.y + a.height <= b.y + 1 || b.y + b.height <= a.y + 1;
    expect.soft(apart, `кот поверх категорий, ${width}px`).toBe(true);
  }
});

test("фон одинаков на всех вкладках, какой бы длины они ни были", async ({ anonymous: page, user }) => {
  await seed(user, [{ display_title: "Сталкер" }]);
  await page.setViewportSize({ width: 1600, height: 900 });
  const backdrops: string[] = [];
  for (const path of ["/library", "/collections", "/stats", "/settings"]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await page.waitForLoadState("networkidle");
    await expect.soft(page).toHaveTitle("MeMento");
    // Ниже последнего блока страница не продолжается пустой полосой.
    const tail = await page.evaluate(
      () => document.documentElement.scrollHeight - document.body.getBoundingClientRect().height,
    );
    expect.soft(tail, `пустая полоса под страницей ${path}`).toBeLessThanOrEqual(1);
    await page.evaluate(() => scrollTo(0, document.body.scrollHeight));
    // Остаётся только фон: содержимое скрыто, но длину страницы не меняет.
    await page.addStyleTag({ content: "#root { visibility: hidden } #root * { visibility: hidden !important }" });
    backdrops.push((await page.screenshot()).toString("base64"));
  }
  expect(new Set(backdrops).size, "разных фонов").toBe(1);
});

test("быстрый поиск: кнопка библиотеки появляется вместе с первым произведением", async ({ anonymous: page, user }) => {
  const field = page.getByRole("searchbox", { name: "Быстрый поиск" });
  const mine = page.getByRole("button", { name: "Найти в библиотеке" });
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Начните с того, что любите" })).toBeVisible();
  await expect(mine).toHaveCount(0);
  // Красная рамка загружена до первого нажатия, иначе бумага поля на миг пропадает.
  const loaded = () =>
    page.evaluate(() =>
      performance
        .getEntriesByType("resource")
        .map((r) => r.name)
        .join(),
    );
  await expect.poll(loaded).toContain("field-on");
  await field.fill("Дюна");
  await field.press("Enter");
  await expect(page).toHaveURL(/\/add\?q=/);

  await seed(user, [{ display_title: "Сталкер" }]);
  await page.goto("/");
  await expect(mine).toBeVisible();
  await field.fill("Сталкер");
  await field.press("Enter");
  await expect(page).toHaveURL(/\/library\?q=/);
});

test("новое произведение добавляют из первой карточки, а не из шапки", async ({ anonymous: page, user }) => {
  await seed(user, [{ display_title: "Сталкер" }]);
  for (const [path, list] of [
    ["/", "Недавно добавленное"],
    ["/library", "Произведения"],
  ] as const) {
    await page.goto(path);
    const first = page.getByRole("list", { name: list }).getByRole("listitem").first();
    await expect(first.getByRole("link", { name: "Добавить произведение" })).toBeVisible();
    await expect(page.getByRole("banner").getByRole("link", { name: "Добавить произведение" })).toHaveCount(0);
    // Нажимается вся карточка, а не только надпись.
    await first.click({ position: { x: 14, y: 90 } });
    await expect(page).toHaveURL(/\/add$/);
    await page.goto(path);
    await first.getByRole("link", { name: "или вручную" }).click();
    await expect(page).toHaveURL(/\/add\/manual$/);
  }
});
