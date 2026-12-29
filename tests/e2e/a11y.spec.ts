import AxeBuilder from "@axe-core/playwright";
import { createUser, localStack, removeUser, type TestUser } from "../helpers.ts";
import { expect, seed, test } from "./fixtures.ts";

const guests: TestUser[] = [];
test.afterEach(async () => {
  for (const friend of guests.splice(0)) await removeUser(localStack(), friend);
});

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
    // Полная компания: восемь столбцов и все цвета, кроме двух.
    const colors = ["ochre", "mustard", "grass", "pine", "sea", "sky", "ink"];
    const friends = await Promise.all(colors.map(() => createUser(localStack(), "e2e")));
    guests.push(...friends);
    await user.client.rpc("create_company", { p_title: "Киноночи", p_name: "Лера", p_color: "rose" });
    const { data: companies } = await user.client.rpc("list_companies");
    for (const [i, friend] of friends.entries()) {
      await seed(friend, [
        {
          display_title: "Доктор Стрейнджлав, или Как я научился не волноваться и полюбил атомную бомбу",
          release_year: 1964,
          personal_rating: i + 2.5,
        },
      ]);
      await friend.client.rpc("join_company", {
        p_code: companies[0].invite_code,
        p_name: i ? `Друг ${i}` : "Константинопольский",
        p_color: colors[i],
      });
    }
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
    // Лист диалога — картинка, и axe меряет текст по затемнению за окном. Подкладываем цвет той же бумаги.
    const backDialog = async () => {
      await page.addStyleTag({ content: "[role=dialog] { background: var(--surface) !important }" });
      // Стиль действует не сразу: без ожидания axe иногда успевал измерить прозрачный лист.
      await expect(page.getByRole("dialog")).not.toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
    };
    for (const path of [
      "/",
      "/library",
      "/library/shared",
      "/join/nothing",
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
    await page.goto("/library/shared");
    await page.getByRole("button", { name: "Люди", exact: true }).click();
    await backDialog();
    await check("люди");
    for (const tight of [320, 768, 1024]) {
      await page.setViewportSize({ width: tight, height: 844 });
      await page.goto("/library/shared");
      await expect(page.getByRole("row", { name: /Стрейнджлав/ })).toBeVisible();
      await check(`общая таблица ${tight}px`);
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
    await backDialog();
    await check("конструктор");
    await page.getByRole("radio", { name: /Заготовки/ }).check();
    await page.getByRole("checkbox", { name: /2020-е/ }).check();
    await check("заготовки");
  });
}
