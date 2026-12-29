import { createUser, localStack, removeUser, type TestUser } from "../helpers.ts";
import { card, expect, items, seed, signIn, test } from "./fixtures.ts";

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

test("на произведение зовут по ссылке, а знакомого — кнопкой", async ({ anonymous: page, user, browser }) => {
  test.setTimeout(60_000);
  await seed(user, [
    { ...dune, personal_rating: 9, status: "completed" },
    { display_title: "Чернобыль", media_type: "series", release_year: 2019, personal_rating: 10 },
    { display_title: "Дневник", media_type: "book", personal_rating: 5 },
  ]);
  await withFriend([{ ...dune, personal_rating: 6, status: "completed" }], async (friend) => {
    await page.goto("/library");
    await expect(page.getByRole("button", { name: "С друзьями" })).toHaveCount(0);
    await page.getByRole("button", { name: "Действия: Дюна" }).click();
    await page.getByRole("menuitem", { name: "Позвать друзей" }).click();
    await page.getByLabel("Ваше имя для друзей").fill("Лера");
    await page.getByRole("button", { name: "Мак", exact: true }).click();
    await page.getByRole("button", { name: "Дальше" }).click();
    const link = await page.getByLabel("Ссылка-приглашение").inputValue();
    expect(link).toContain("/join/");

    const context = await browser.newContext();
    const guest = await context.newPage();
    await signIn(guest, friend);
    await guest.goto(new URL(link).pathname);
    await expect(guest.getByRole("list", { name: "Кто уже здесь" })).toHaveText("Лера");
    // Занятый цвет не выбирается.
    const poppy = guest.getByRole("button", { name: "Мак, занят: Лера" });
    await poppy.click({ force: true });
    await expect(poppy).toHaveAttribute("aria-pressed", "false");
    await guest.getByLabel("Ваше имя для друзей").fill("Аня");
    await guest.getByRole("button", { name: "Море" }).click();
    await guest.getByRole("button", { name: "Принять" }).click();
    // Своя карточка, которая уже была, а не вторая такая же.
    const opinions = guest.getByRole("list", { name: "Сравнение оценок" }).getByRole("listitem");
    await expect(opinions).toHaveText(["Лера9", "TMDB7,8", "Вы6"]);

    // В своей обычной библиотеке: у Дюны оценка друга, у остального ничего.
    await page.goto("/library");
    await expect(card(page, "Дюна").getByRole("list", { name: "Друзья" })).toContainText("Аня: 6");
    await expect(page.getByRole("list", { name: "Друзья" })).toHaveCount(1);
    // Рядом и оценка каталога, откуда взят тайтл.
    await expect(card(page, "Дюна").getByTitle("TMDB: 7,8 из 10")).toBeVisible();

    // Второй раз ссылка не нужна.
    await page.getByRole("button", { name: "Действия: Чернобыль" }).click();
    await page.getByRole("menuitem", { name: "Позвать друзей" }).click();
    await page.getByRole("button", { name: "Позвать: Аня" }).click();
    await expect(page.getByText("Аня: приглашение отправлено")).toBeVisible();
    await expect(page.getByText("ещё не ответили")).toBeVisible();
    await guest.goto("/");
    await guest.getByRole("button", { name: "Принять: Чернобыль" }).click();
    await expect(guest.getByText("«Чернобыль» теперь с друзьями")).toBeVisible();
    await expect(guest.getByRole("region", { name: "Приглашения" })).toHaveCount(0);
    await expect(card(guest, "Чернобыль", "Недавно добавленное").getByRole("list", { name: "Друзья" })).toContainText(
      "Лера: 10",
    );
    await context.close();

    await page.goto("/library");
    await expect(card(page, "Чернобыль").getByRole("list", { name: "Друзья" })).toContainText("Аня: запланировано");
    await page.getByRole("button", { name: "С друзьями" }).click();
    await expect(items(page)).toHaveCount(2);
    await expect(page).toHaveURL(/friends=1/);

    // Выход закрывает оценки с обеих сторон.
    await card(page, "Дюна").getByRole("link", { name: "Дюна" }).first().click();
    await page.getByRole("button", { name: "Позвать друзей" }).click();
    await page.getByRole("button", { name: "Перестать делиться" }).click();
    await page.getByRole("button", { name: "Перестать", exact: true }).click();
    await expect(page.getByRole("button", { name: "Получить ссылку" })).toBeVisible();
    const { data: hers } = await friend.client.from("user_library").select("work_id");
    const { data: marks } = await friend.client.rpc("friend_marks", { p_work_ids: hers!.map((w) => w.work_id) });
    expect(Object.keys(marks)).toHaveLength(1);
  });
});

test("приглашённый без аккаунта регистрируется и получает произведение", async ({ anonymous: page }) => {
  const host = await createUser(localStack(), "e2e");
  let created: string | undefined;
  try {
    const [work] = await seed(host, [{ ...dune, personal_rating: 9 }]);
    await host.client.rpc("share_title", { p_work_id: work, p_name: "Лера", p_color: "poppy" });
    const share = async () => (await host.client.rpc("title_shares", { p_work_id: work })).data[0];
    await page.goto(`/join/${(await share()).invite_code}`);
    await expect(page.getByText("Друзья зовут вас")).toBeVisible();
    await page.getByLabel(/Имя/).fill("Аня");
    await page.getByLabel("Почта").fill(`e2e-${crypto.randomUUID()}@example.test`);
    await page.getByLabel("Пароль").fill("correct-horse-battery");
    await page.getByRole("button", { name: "Создать аккаунт" }).click();
    await expect(page.getByLabel("Ваше имя для друзей")).toHaveValue("Аня");
    await page.getByRole("button", { name: "Принять" }).click();
    await expect(page.getByRole("heading", { name: "Дюна" })).toBeVisible();
    await expect(page.getByRole("list", { name: "Друзья на этом произведении" })).toHaveText("Лера");
    created = (await share()).members.find((m: { is_me: boolean }) => !m.is_me)?.user_id;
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
