import { expect, test } from "./fixtures.ts";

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
