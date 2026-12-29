import AxeBuilder from "@axe-core/playwright";
import { expect, seed, test } from "./fixtures.ts";

for (const [scheme, width] of [
  ["light", 1280],
  ["dark", 390],
] as const) {
  test(`доступность и вёрстка: ${scheme}, ${width}px`, async ({ anonymous: page, user }) => {
    test.setTimeout(90_000);
    const [id] = await seed(user, [
      {
        display_title: "Доктор Стрейнджлав, или Как я научился не волноваться и полюбил атомную бомбу",
        release_year: 1964,
        genres: ["комедия"],
        personal_rating: 9,
        status: "completed",
      },
      { display_title: "Рентгеноэлектрокардиографический", media_type: "book" },
    ]);
    await user.client.from("collections").insert({
      name: "Полка",
      collection_type: "smart",
      is_pinned: true,
      sort_config: { by: "title", dir: "asc" },
      rules: { match: "all", conditions: [{ field: "status", op: "in", value: ["completed"] }] },
    });
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
    await page.setViewportSize({ width, height: 844 });

    const check = async (name: string) => {
      const { violations } = await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
        .analyze();
      expect
        .soft(
          violations.map(
            (v) => `${name}: ${v.id} ${v.nodes.map((n) => `${n.target} ${n.any[0]?.message ?? ""}`).join(" | ")}`,
          ),
        )
        .toEqual([]);
      expect
        .soft(
          await page.evaluate(() => document.documentElement.scrollWidth - innerWidth),
          `${name}: горизонтальная прокрутка`,
        )
        .toBeLessThanOrEqual(0);
    };
    for (const path of [
      "/",
      "/library",
      `/work/${id}`,
      "/add?q=Дюна 2021",
      "/add/manual",
      "/collections",
      "/stats",
      "/settings",
      "/nothing",
    ]) {
      await page.goto(path);
      await expect(page.getByRole("heading").first()).toBeVisible();
      await page.waitForLoadState("networkidle");
      await check(path);
    }
    // Самая тесная шапка: разделы уже наверху, а места ещё мало.
    await page.setViewportSize({ width: 768, height: 844 });
    await page.goto("/settings");
    const logo = await page.getByAltText("MeMento").boundingBox();
    expect.soft(logo!.width / logo!.height, "логотип не сплющен").toBeGreaterThan(3.5);
    await check("шапка 768px");
    await page.setViewportSize({ width, height: 844 });
    await page.goto("/collections");
    await page.getByRole("button", { name: "Новая коллекция" }).click();
    await page.getByRole("radio", { name: /Умная/ }).check();
    // Лист диалога — картинка, и axe меряет текст по затемнению за окном. Подкладываем цвет той же бумаги.
    await page.addStyleTag({ content: "[role=dialog] { background: var(--surface) !important }" });
    await check("конструктор");
  });
}
