import { card, expect, items, seed, setRating, test } from "./fixtures.ts";
import type { Page } from "@playwright/test";

async function createManual(page: Page, name: string) {
  await page.goto("/collections");
  await page.getByRole("button", { name: "Новая коллекция" }).click();
  await page.getByRole("dialog").getByLabel("Название").fill(name);
  await page.getByRole("dialog").getByRole("button", { name: "Создать" }).click();
  await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
}

test("6 и 10. одно произведение в двух коллекциях, удаление из одной", async ({ anonymous: page, user }) => {
  await seed(user, [{ display_title: "Сталкер" }]);
  await createManual(page, "Тарковский");
  await page.getByRole("button", { name: "Добавить из библиотеки" }).click();
  await page.getByRole("button", { name: "Добавить: Сталкер" }).click();
  await expect(page.getByRole("button", { name: "Добавить: Сталкер" })).toBeDisabled();
  await page.keyboard.press("Escape");
  await expect(card(page, "Сталкер", "Коллекция «Тарковский»")).toBeVisible();
  await createManual(page, "Пересмотреть");

  await page.goto("/library");
  await card(page, "Сталкер")
    .getByRole("button", { name: /^Действия/ })
    .click();
  await page.getByRole("menuitem", { name: "Добавить в коллекции" }).click();
  await expect(page.getByRole("checkbox", { name: "Тарковский" })).toBeChecked();
  await page.getByRole("checkbox", { name: "Пересмотреть" }).click();
  await expect(page.getByRole("checkbox", { name: "Пересмотреть" })).toBeChecked();
  await page.keyboard.press("Escape");

  await page.goto("/collections");
  await expect(page.getByText("1 произведение")).toHaveCount(2);
  await page.getByRole("link", { name: /Тарковский/ }).click();
  await card(page, "Сталкер", "Коллекция «Тарковский»")
    .getByRole("button", { name: /^Действия/ })
    .click();
  await page.getByRole("menuitem", { name: "Убрать из этой коллекции" }).click();
  await expect(page.getByRole("heading", { name: "Пока пусто" })).toBeVisible();

  await page.goto("/library");
  await expect(items(page)).toHaveCount(1);
  await card(page, "Сталкер").getByRole("link").click();
  const membership = page.getByRole("list", { name: "Входит в коллекции" }).getByRole("listitem");
  await expect(membership).toHaveText(["Пересмотреть"]);

  // Удаление самой коллекции тоже не трогает произведение.
  await membership.getByRole("link").click();
  await page.getByRole("button", { name: "Действия с коллекцией" }).click();
  await page.getByRole("menuitem", { name: "Удалить коллекцию" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Удалить коллекцию" }).click();
  await expect(page.getByRole("link", { name: /Пересмотреть/ })).toHaveCount(0);
  await page.goto("/library");
  await expect(items(page)).toHaveCount(1);
});

test("7. умная коллекция собирается по условиям и обновляется сама", async ({ anonymous: page, user }) => {
  await seed(user, [
    { display_title: "Сталкер", genres: ["фантастика"], personal_rating: 9.5 },
    { display_title: "Солярис", media_type: "book", genres: ["фантастика"], personal_rating: 8 },
    { display_title: "Зеркало", genres: ["драма"], personal_rating: 9 },
  ]);
  await page.goto("/collections");
  await page.getByRole("button", { name: "Новая коллекция" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("radio", { name: /Умная/ }).check();
  await dialog.getByLabel("Название", { exact: true }).fill("Лучшая фантастика");
  await dialog.getByRole("button", { name: "Создать" }).click();
  await expect(dialog.getByText("Заполните значения во всех условиях")).toBeVisible();

  await dialog.getByLabel("Поле, условие 1").selectOption("genre");
  await dialog.getByPlaceholder("Например: драма").fill("фантастика");
  await dialog.getByPlaceholder("Например: драма").press("Enter");
  await expect(dialog.getByText("Сейчас подходит: 2 произведения")).toBeVisible();
  await dialog.getByRole("button", { name: "Ещё условие" }).click();
  await dialog.getByLabel("Значение, условие 2").selectOption("9");
  await expect(dialog.getByText("Сейчас подходит: 1 произведение")).toBeVisible();
  await dialog.getByRole("button", { name: "Создать" }).click();

  const list = "Коллекция «Лучшая фантастика»";
  await expect(items(page, list)).toHaveCount(1);
  await expect(page.getByText("Жанр: фантастика; моя оценка не меньше 9.")).toBeVisible();
  await page.goto("/library");
  const solaris = card(page, "Солярис").getByRole("button", { name: /^Моя оценка/ });
  await setRating(page, solaris, "10");
  await expect(solaris).toHaveAccessibleName(/10$/);
  await page.getByRole("link", { name: "Коллекции" }).click();
  await page.getByRole("link", { name: /Лучшая фантастика/ }).click();
  await expect(items(page, list)).toHaveCount(2);
});

test("свой порядок и закрепление на главной", async ({ anonymous: page, user }) => {
  const ids = await seed(
    user,
    ["Первый", "Второй", "Третий"].map((display_title) => ({ display_title })),
  );
  const { data } = await user.client
    .from("collections")
    .insert({ name: "Очередь", collection_type: "manual", sort_config: { by: "position", dir: "asc" } })
    .select("id")
    .single();
  for (const id of ids) await user.client.rpc("add_to_collection", { p_collection_id: data!.id, p_work_id: id });
  await page.goto(`/collections/${data!.id}`);
  const titles = items(page, "Коллекция «Очередь»").locator("a > span[title]");
  await expect(titles).toHaveText(["Первый", "Второй", "Третий"]);
  const menu = page.getByRole("button", { name: "Действия с коллекцией" });
  await menu.click();
  await page.getByRole("menuitem", { name: "Изменить порядок" }).click();
  await page.getByRole("button", { name: "В начало: Третий" }).click();
  await page.getByRole("button", { name: "Сохранить порядок" }).click();
  await expect(titles).toHaveText(["Третий", "Первый", "Второй"]);
  await menu.click();
  await page.getByRole("menuitem", { name: "Закрепить на главной" }).click();
  await expect(page.getByText("Закреплена на главной")).toBeVisible();
  await page.goto("/");
  await expect(page.getByRole("link", { name: /Очередь/ })).toBeVisible();
});

test("заготовки создают сразу несколько коллекций и не повторяются", async ({ anonymous: page, user }) => {
  await seed(user, [
    { display_title: "Сталкер", release_year: 1979, personal_rating: 9.5, status: "completed" },
    { display_title: "Дюна", release_year: 2021, personal_rating: 8 },
  ]);
  await page.goto("/collections");
  const dialog = page.getByRole("dialog");
  const open = async () => {
    await page.getByRole("button", { name: "Новая коллекция" }).click();
    await dialog.getByRole("radio", { name: /Заготовки/ }).check();
  };
  await open();
  await expect(dialog.getByLabel("Название")).toHaveCount(0);
  await dialog.getByRole("button", { name: "Создать" }).click();
  await expect(dialog.getByText("Отметьте хотя бы одну заготовку")).toBeVisible();
  await dialog.getByRole("button", { name: "По годам: отметить все" }).click();
  await dialog.getByRole("checkbox", { name: /Отличное/ }).check();
  await dialog.getByRole("button", { name: "Создать" }).click();
  await expect(page.getByText("Создано: 5 коллекций")).toBeVisible();

  const cards = page.getByRole("main").getByRole("listitem");
  await expect(cards).toHaveText([
    /20 век.*1 произведение/,
    /2000-е.*пока пустая/,
    /2010-е.*пока пустая/,
    /2020-е.*1 произведение/,
    /Отличное.*1 произведение/,
  ]);

  await open();
  await expect(dialog.getByRole("checkbox", { name: /20 век/ })).toBeDisabled();
  await dialog.getByRole("checkbox", { name: /Завершено/ }).check();
  await dialog.getByRole("button", { name: "Создать" }).click();
  // Одна заготовка открывается сразу, как и обычная новая коллекция.
  await expect(page.getByRole("heading", { level: 1, name: "Завершено" })).toBeVisible();
  await expect(items(page, "Коллекция «Завершено»")).toHaveCount(1);
});
