import { mockOutage } from "../helpers.ts";
import { expect, test } from "./fixtures.ts";

// Рубильник один на весь тестовый сервер.
test.describe.configure({ mode: "serial" });
test.afterEach(() => mockOutage([]));

test("12. при недоступных каталогах добавление вручную работает", async ({ anonymous: page, user: _user }) => {
  await mockOutage(["tmdb", "igdb", "twitch", "openlibrary", "mangaupdates", "musicbrainz"]);
  // Уникальное название: ответа нет в кэше.
  const title = `Неизвестное ${Date.now()}`;
  await page.goto("/add");
  await page.getByLabel("Название").fill(title);
  await page.getByRole("button", { name: "Найти" }).click();
  await expect(page.getByRole("heading", { name: "Каталоги сейчас не отвечают" })).toBeVisible({ timeout: 30_000 });
  await page.getByRole("link", { name: "Добавить вручную" }).click();
  await expect(page.getByLabel("Название", { exact: true })).toHaveValue(title);
  await page.getByRole("button", { name: "Сохранить в библиотеку" }).click();
  await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
});

test("частичный сбой: рабочие каталоги отвечают, про сломанный сказано", async ({ anonymous: page, user: _user }) => {
  await mockOutage(["igdb", "twitch"]);
  await page.goto("/add?q=бегущий");
  await expect(page.getByRole("list", { name: "Результаты поиска" })).toBeVisible();
  await page.goto("/add?q=ведьмак&type=game");
  await expect(page.getByText("IGDB недоступен")).toBeVisible({ timeout: 30_000 });
});
