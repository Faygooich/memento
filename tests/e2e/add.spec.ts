import { card, expect, items, seed, setRating, test } from "./fixtures.ts";

test("2 и 3. поиск, выбор нужного из похожих, проверка и сохранение", async ({ anonymous: page, user: _user }) => {
  await page.goto("/");
  await page.getByRole("banner").getByRole("link", { name: "Добавить произведение" }).click();
  await page.getByLabel("Название").fill("Дюна");
  await page.getByRole("button", { name: "Найти" }).click();

  const results = page.getByRole("list", { name: "Результаты поиска" }).getByRole("listitem");
  await expect(results).toHaveCount(3);
  // Год не указан, фильмов два: приложение не должно делать вид, что знает ответ.
  await expect(page.getByText("Скорее всего, это оно")).toHaveCount(0);

  await page.getByLabel("Название").fill("Дюна 1984");
  await page.getByRole("button", { name: "Найти" }).click();
  await expect(results.first()).toContainText("Скорее всего, это оно");
  await expect(results.first()).toContainText("1984");
  await page.getByRole("button", { name: "Выбрать: Дюна, 1984, фильм" }).click();

  await expect(page.getByLabel("Название", { exact: true })).toHaveValue("Дюна");
  await expect(page.getByLabel("Год выпуска")).toHaveValue("1984");
  await page.getByLabel("Название", { exact: true }).fill("Дюна Линча");
  await page.getByRole("button", { name: /^Статус/ }).click();
  await page.getByRole("menuitemradio", { name: "Завершено" }).click();
  await setRating(page, page.getByRole("button", { name: /^Моя оценка/ }), "7,5");
  await page.getByRole("button", { name: "Сохранить в библиотеку" }).click();

  await expect(page.getByRole("heading", { level: 1, name: "Дюна Линча" })).toBeVisible();
  await expect(page.getByText("Дэвид Линч")).toBeVisible();
  await expect(page.getByRole("button", { name: /^Моя оценка/ })).toContainText("7,5");
  await expect(page.getByText("Исправлено вами и не перезаписывается: название")).toBeVisible();

  // Тот же фильм второй раз не добавить: поиск ведёт к существующей записи.
  await page.goto("/add?q=Дюна 1984&type=movie");
  await page.getByRole("link", { name: "Уже в библиотеке, открыть" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Дюна Линча" })).toBeVisible();
});

test("русское название из списка переходит в карточку, хотя у произведения оно английское", async ({
  anonymous: page,
  user: _user,
}) => {
  await page.goto("/add?q=Пикник на обочине&type=book");
  await page.getByRole("button", { name: "Выбрать: Пикник на обочине, 1972, книга" }).click();
  await expect(page.getByLabel("Название", { exact: true })).toHaveValue("Пикник на обочине");
  await page.getByRole("button", { name: "Сохранить в библиотеку" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Пикник на обочине" })).toBeVisible();
  await expect(page.getByText("Roadside Picnic")).toBeVisible();
});

test("ошибочный выбор исправляется, личное остаётся", async ({ anonymous: page, user }) => {
  const [id] = await seed(user, [
    { display_title: "Дюна", notes: "моя заметка", personal_rating: 9, status: "completed" },
  ]);
  await page.goto(`/work/${id}`);
  await page.getByRole("button", { name: "Действия с карточкой" }).click();
  await page.getByRole("menuitem", { name: "Привязать к каталогу" }).click();
  await page.getByRole("button", { name: /^Заменить на это: Дюна, 2021/ }).click();
  await expect(page.getByText("Дени Вильнёв").first()).toBeVisible();
  await expect(page.getByLabel("Моя заметка")).toHaveValue("моя заметка");
  await expect(page.getByRole("button", { name: /^Моя оценка/ })).toContainText("9");
});

test("4 и 5. ручное создание, оценка и заметка с переносами строк", async ({ anonymous: page, user }) => {
  await seed(user, [{ display_title: "Домашнее видео", release_year: 2005 }]);
  await page.goto("/add/manual");
  await page.getByRole("button", { name: "Сохранить в библиотеку" }).click();
  await expect(page.getByText("Введите название")).toBeVisible();

  await page.getByLabel("Название", { exact: true }).fill("Домашнее видео");
  await expect(page.getByText("Похожее уже есть в библиотеке")).toBeVisible();
  await page.getByLabel("Название", { exact: true }).fill("Лето на даче");
  await page.getByLabel("Год выпуска").fill("2012");
  await page.getByLabel("Жанры").fill("семейное");
  await page.getByLabel("Жанры").press("Enter");
  await page.getByRole("button", { name: "Сохранить в библиотеку" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Лето на даче" })).toBeVisible();

  await setRating(page, page.getByRole("button", { name: /^Моя оценка/ }), "10");
  await expect(page.getByRole("button", { name: /^Моя оценка/ })).toHaveAccessibleName(/10$/);
  const note = page.getByLabel("Моя заметка");
  await note.fill("Первая строка\n\nТретья <b>строка</b>");
  await page.getByRole("button", { name: "Сохранить заметку" }).click();
  await expect(page.getByText("Заметка сохранена")).toBeVisible();

  await page.reload();
  await expect(note).toHaveValue("Первая строка\n\nТретья <b>строка</b>");
  await expect(page.getByRole("button", { name: /^Моя оценка/ })).toHaveAccessibleName(/10$/);

  await page.goto("/library");
  await expect(items(page)).toHaveCount(2);
  await expect(card(page, "Лето на даче")).toBeVisible();
});

test("саундтрек находится в MusicBrainz и добавляется ссылкой", async ({ anonymous: page, user }) => {
  const [id] = await seed(user, [{ display_title: "Дюна", original_title: "Dune" }]);
  await page.goto(`/work/${id}`);
  await page.getByRole("button", { name: "Найти" }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: /^Добавить:/ })
    .first()
    .click();
  await expect(page.getByText("Саундтрек добавлен")).toBeVisible();
  await expect(page.getByRole("link", { name: /Dune/ }).last()).toHaveAttribute(
    "href",
    /^https:\/\/musicbrainz\.org\//,
  );
});

test("сводная оценка критиков появляется, когда данных хватает", async ({ anonymous: page, user }) => {
  const [id] = await seed(user, [{ display_title: "Дюна" }]);
  await page.goto(`/work/${id}`);
  await expect(page.getByText("Оценок критиков нет")).toBeVisible();
  for (const [source, score, scale, votes] of [
    ["Первый", "80", "100", "3"],
    ["Второй", "6", "10", "3"],
  ] as const) {
    await page.getByRole("button", { name: "Добавить оценку" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("Источник").fill(source);
    await dialog.getByLabel("Шкала").selectOption(scale);
    await dialog.getByLabel("Оценка", { exact: true }).fill(score);
    await dialog.getByLabel("Число рецензий или голосов").fill(votes);
    await dialog.getByRole("button", { name: "Добавить" }).click();
    await expect(dialog).toHaveCount(0);
    if (source === "Первый") await expect(page.getByText("мало данных")).toBeVisible();
  }
  await expect(page.getByText("из 100 у критиков")).toBeVisible();
  await expect(page.getByText("6 рецензий, 2 источника")).toBeVisible();
  await expect(page.getByText("70", { exact: true })).toBeVisible();
});
test("категория на «Главной» открывает поиск уже с этой категорией", async ({ anonymous: page, user: _user }) => {
  await page.goto("/");
  const categories = page.getByRole("list", { name: "Найти в каталогах по категории" }).getByRole("link");
  await expect(categories).toHaveCount(8);
  await categories.filter({ hasText: "Книга" }).click();
  await expect(page).toHaveURL(/\/add\?type=book$/);
  await expect(page.getByRole("button", { name: "Категория: книга" })).toBeVisible();

  // Курсор уже в поле: можно сразу печатать.
  await expect(page.getByLabel("Название")).toBeFocused();
  await page.keyboard.type("Пикник на обочине");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/type=book/);
  await expect(page.getByRole("button", { name: "Выбрать: Пикник на обочине, 1972, книга" })).toBeVisible();
});
