import { createUser, localStack, removeUser, type TestUser } from "../helpers.ts";
import { card, expect, seed, setRating, signIn, test } from "./fixtures.ts";

const dune = {
  display_title: "Дюна",
  release_year: 2021,
  external: { provider: "tmdb", external_id: "movie/438631" },
  ratings: [{ provider: "tmdb", source_name: "TMDB", kind: "audience", score: 7.8, scale_max: 10, vote_count: 900 }],
};

/** Друг с библиотекой. Удаляется после сценария, даже если тот упал. */
async function withFriend(works: Record<string, unknown>[], run: (friend: TestUser) => Promise<void>) {
  const friend = await createUser(localStack(), "e2e");
  try {
    await seed(friend, works);
    await run(friend);
  } finally {
    await removeUser(localStack(), friend);
  }
}

test("компания, приглашение, цвета и сравнение оценок", async ({ anonymous: page, user, browser }) => {
  test.setTimeout(60_000);
  await seed(user, [
    { ...dune, personal_rating: 9, status: "completed" },
    { display_title: "Дневник", media_type: "book", personal_rating: 5 },
  ]);
  const friendWorks = [
    { ...dune, personal_rating: 6, status: "completed" },
    { display_title: "Чернобыль", media_type: "series", release_year: 2019, personal_rating: 10, status: "completed" },
  ];
  await withFriend(friendWorks, async (friend) => {
    await page.goto("/library");
    await page.getByRole("link", { name: "Общая" }).click();
    await page.getByRole("button", { name: "Создать компанию" }).click();
    await page.getByLabel("Название компании").fill("Киноночи");
    await page.getByLabel("Ваше имя для друзей").fill("Лера");
    await page.getByRole("button", { name: "Роза" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Создать компанию" }).click();
    await page.getByRole("button", { name: "Позвать друзей" }).click();
    const link = await page.getByLabel("Ссылка-приглашение").inputValue();
    expect(link).toContain("/join/");

    const context = await browser.newContext();
    const guest = await context.newPage();
    await signIn(guest, friend);
    await guest.goto(new URL(link).pathname);
    await expect(guest.getByText("Киноночи")).toBeVisible();
    // Занятый цвет не выбирается.
    const rose = guest.getByRole("button", { name: "Роза, занят: Лера" });
    await rose.click({ force: true });
    await expect(rose).toHaveAttribute("aria-pressed", "false");
    await guest.getByLabel("Ваше имя для друзей").fill("Аня");
    await guest.getByRole("button", { name: "Море" }).click();
    await guest.getByRole("button", { name: "Вступить" }).click();
    await expect(guest.getByRole("row", { name: /Дюна/ })).toBeVisible();
    await context.close();

    await page.goto("/library/shared");
    const row = page.getByRole("row", { name: /Дюна/ });
    await expect(row).toContainText("разошлись на 3");
    await expect(row.getByRole("cell")).toHaveText(["9", "6", "7,5", "7,8"]);

    // Чего ещё не видели — в планы одной кнопкой.
    await page.getByRole("button", { name: "Новое для меня" }).click();
    await expect(page.getByRole("row", { name: /Дюна/ })).toHaveCount(0);
    await page.getByRole("button", { name: "Добавить себе: Чернобыль" }).click();
    // Запланированное остаётся новым, пока не посмотрено.
    const series = page.getByRole("row", { name: /Чернобыль/ });
    await expect(series.getByRole("link", { name: /Чернобыль/ })).toBeVisible();
    await setRating(page, series.getByRole("button", { name: /Моя оценка/ }), "8");
    await expect(page.getByText("Вы видели всё, что видели друзья")).toBeVisible();
    await page.getByRole("button", { name: "Показать всё" }).click();
    await expect(series.getByRole("cell").nth(2)).toHaveText("9");

    // В своей библиотеке и на карточке.
    await page.goto("/library");
    await expect(card(page, "Дюна").getByRole("list", { name: "Оценки друзей" })).toHaveText("Аня: 6");
    await card(page, "Дюна").getByRole("link", { name: "Дюна" }).first().click();
    await expect(page.getByRole("list", { name: "Сравнение оценок" }).getByRole("listitem")).toHaveText([
      "Вы9",
      "TMDB7,8",
      "Аня6",
    ]);

    // Скрытое пропадает у друга.
    await page.getByRole("button", { name: "Действия с карточкой" }).click();
    await page.getByRole("menuitem", { name: "Скрыть от друзей" }).click();
    await expect(page.getByText("Скрыто от друзей").first()).toBeVisible();
    const { data: companies } = await friend.client.rpc("list_companies");
    const { data: table } = await friend.client.rpc("company_table", { p_company: companies[0].id });
    const hers = table.items.find((i: { display_title: string }) => i.display_title === "Дюна");
    expect(hers.marks.map((m: { user_id: string }) => m.user_id)).toEqual([friend.id]);

    // Выход закрывает доступ с обеих сторон.
    await page.goto("/library/shared");
    await page.getByRole("button", { name: "Люди", exact: true }).click();
    await page.getByRole("button", { name: "Выйти из компании" }).click();
    await page.getByRole("button", { name: "Выйти", exact: true }).click();
    await expect(page.getByText("Соберите компанию")).toBeVisible();
  });
});

test("приглашённый без аккаунта регистрируется и попадает к приглашению", async ({ anonymous: page }) => {
  const host = await createUser(localStack(), "e2e");
  let created: string | undefined;
  try {
    await host.client.rpc("create_company", { p_title: "Киноночи", p_name: "Лера", p_color: "rose" });
    const { data } = await host.client.rpc("list_companies");
    await page.goto(`/join/${data[0].invite_code}`);
    await expect(page.getByText("Друзья зовут вас")).toBeVisible();
    await page.getByLabel(/Имя/).fill("Аня");
    await page.getByLabel("Почта").fill(`e2e-${crypto.randomUUID()}@example.test`);
    await page.getByLabel("Пароль").fill("correct-horse-battery");
    await page.getByRole("button", { name: "Создать аккаунт" }).click();
    await expect(page.getByLabel("Ваше имя для друзей")).toHaveValue("Аня");
    await page.getByRole("button", { name: "Вступить" }).click();
    await expect(page.getByText("Таблица пока пустая")).toBeVisible();
    const { data: after } = await host.client.rpc("list_companies");
    created = after[0].members.find((m: { is_me: boolean }) => !m.is_me)?.user_id;
    expect(created).toBeTruthy();
  } finally {
    if (created) await removeUser(localStack(), { ...host, id: created });
    await removeUser(localStack(), host);
  }
});

test("недействительное приглашение объясняет, что делать", async ({ anonymous: page, user }) => {
  expect(user.id).toBeTruthy();
  await page.goto("/join/nothing");
  await expect(page.getByText("Приглашение больше не действует")).toBeVisible();
});
