import { card, expect, items, seed, setRating, test } from "./fixtures.ts";

const WORKS = [
  {
    display_title: "Солярис",
    media_type: "book",
    release_year: 1961,
    genres: ["фантастика"],
    personal_rating: 8,
    status: "completed",
  },
  {
    display_title: "Сталкер",
    release_year: 1979,
    genres: ["фантастика", "драма"],
    personal_rating: 9.5,
    status: "completed",
  },
  { display_title: "Зеркало", release_year: 1975, genres: ["драма"], personal_rating: 7, status: "completed" },
  {
    display_title: "Ёжик в тумане",
    media_type: "cartoon",
    release_year: 1975,
    personal_rating: 10,
    status: "completed",
  },
  { display_title: "Disco Elysium", media_type: "game", release_year: 2019, genres: ["детектив"] },
];
const titles = (page: import("@playwright/test").Page) => items(page).locator("a > span[title]");

test("8 и 9. фильтры вместе, сортировка, адрес и перезагрузка", async ({ anonymous: page, user }) => {
  await seed(user, WORKS);
  await page.goto("/library");
  await expect(items(page)).toHaveCount(5);

  await page.getByRole("button", { name: "Жанр" }).click();
  await page.getByRole("checkbox", { name: /драма/ }).check();
  await page.keyboard.press("Escape");
  await expect(items(page)).toHaveCount(2);
  await page.getByRole("button", { name: "Моя оценка", exact: true }).click();
  await page.getByLabel("От", { exact: true }).selectOption("8");
  await page.keyboard.press("Escape");
  await expect(titles(page)).toHaveText(["Сталкер"]);
  await page.getByRole("button", { name: "Сбросить" }).click();
  await expect(items(page)).toHaveCount(5);

  await page.getByLabel("Сортировка").selectOption("rating");
  await expect(titles(page)).toHaveText(["Ёжик в тумане", "Сталкер", "Солярис", "Зеркало", "Disco Elysium"]);
  await page.getByRole("button", { name: /^Порядок/ }).click();
  await expect(titles(page).first()).toHaveText("Зеркало");
  // Без оценки — всегда в конце, а не как «ноль».
  await expect(titles(page).last()).toHaveText("Disco Elysium");

  await page.getByLabel("Поиск по библиотеке").fill("ежик");
  await expect(titles(page)).toHaveText(["Ёжик в тумане"]);
  await expect(page).toHaveURL(/q=/);
  await page.reload();
  await expect(page.getByLabel("Поиск по библиотеке")).toHaveValue("ежик");
  await expect(titles(page)).toHaveText(["Ёжик в тумане"]);
});

test("быстрый статус и оценка из сетки и списка, удаление с подтверждением", async ({ anonymous: page, user }) => {
  await seed(user, WORKS.slice(0, 2));
  await page.goto("/library");
  const solaris = card(page, "Солярис");
  await solaris.getByRole("button", { name: /^Статус/ }).click();
  await page.getByRole("menuitemradio", { name: "Заброшено" }).click();
  await setRating(page, solaris.getByRole("button", { name: /^Моя оценка/ }), "6,5");
  await expect(solaris.getByRole("button", { name: /^Моя оценка/ })).toHaveAccessibleName(/6,5$/);

  await page.getByRole("button", { name: "Список" }).click();
  await page.reload();
  await expect(page.getByRole("button", { name: "Список" })).toHaveAttribute("aria-pressed", "true");
  await expect(solaris.getByRole("button", { name: /^Статус/ })).toHaveAccessibleName(/заброшено$/);
  await expect(solaris.getByRole("button", { name: /^Моя оценка/ })).toHaveAccessibleName(/6,5$/);

  await solaris.getByRole("button", { name: /^Действия/ }).click();
  await page.getByRole("menuitem", { name: "Удалить из библиотеки" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Отмена" }).click();
  await expect(items(page)).toHaveCount(2);
  await solaris.getByRole("button", { name: /^Действия/ }).click();
  await page.getByRole("menuitem", { name: "Удалить из библиотеки" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Удалить" }).click();
  await expect(items(page)).toHaveCount(1);
});

test("страницы, несуществующая страница и главная", async ({ anonymous: page, user }) => {
  await seed(
    user,
    Array.from({ length: 50 }, (_, i) => ({ display_title: `Фильм ${String(i + 1).padStart(2, "0")}` })),
  );
  await page.goto("/library?sort=title&dir=asc");
  await expect(items(page)).toHaveCount(48);
  await page.getByRole("button", { name: "Дальше" }).click();
  await expect(titles(page)).toHaveText(["Фильм 49", "Фильм 50"]);
  await page.goto("/library?page=99");
  await page.getByRole("button", { name: "На первую" }).click();
  await expect(items(page)).toHaveCount(48);

  await page.goto("/");
  await expect(items(page, "Недавно добавленное")).toHaveCount(12);
  await page.getByLabel("Быстрый поиск").fill("Фильм 07");
  await page.getByRole("button", { name: "Найти в библиотеке" }).click();
  await expect(titles(page)).toHaveText(["Фильм 07"]);
  await page.goto("/stats");
  await expect(page.getByText("Всего в библиотеке").locator("..")).toContainText("50");
});

test("категории выбираются сеткой вырезок: фильтр, поиск в каталогах, ручное создание", async ({
  anonymous: page,
  user,
}) => {
  await seed(user, [
    { display_title: "Сталкер" },
    { display_title: "Берсерк", media_type: "manga" },
    { display_title: "Дюна", media_type: "book" },
  ]);
  await page.goto("/library");
  await page.getByRole("button", { name: "Категория" }).click();
  const grid = page.getByRole("group", { name: "Категории" });
  await expect(grid.getByRole("button")).toHaveCount(9);
  await expect(grid.getByRole("button", { name: "Любая" })).toHaveAttribute("aria-pressed", "true");
  await grid.getByRole("button", { name: "Манга" }).click();
  await grid.getByRole("button", { name: "Книга" }).click();
  await expect(items(page)).toHaveCount(2);
  await grid.getByRole("button", { name: "Любая" }).click();
  await expect(items(page)).toHaveCount(3);

  await page.goto("/add");
  await page.getByRole("button", { name: "Категория: любая" }).click();
  // С клавиатуры: из первой клетки вправо и вниз.
  await grid.getByRole("button", { name: "Любая" }).focus();
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowDown");
  await expect(grid.getByRole("button", { name: "Мультфильм" })).toBeFocused();
  await page.keyboard.press("Enter");
  await page.getByLabel("Название").fill("Ёжик");
  await page.getByRole("button", { name: "Найти", exact: true }).click();
  await expect(page).toHaveURL(/type=cartoon/);

  await page.goto("/add/manual");
  await page.getByRole("button", { name: /^Категория/ }).click();
  await expect(grid.getByRole("button")).toHaveCount(8);
  await grid.getByRole("button", { name: "Манга" }).click();
  await expect(page.getByRole("button", { name: "Категория: манга" })).toBeVisible();
});
