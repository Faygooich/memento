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
    // Полное произведение: восемь человек, один без оценки, и ещё одно приглашение без ответа.
    const colors = ["cherry", "mustard", "lime", "pine", "mint", "sky", "violet"];
    const friends = await Promise.all(colors.map(() => createUser(localStack(), "e2e")));
    guests.push(...friends);
    await user.client.rpc("share_title", { p_work_id: id, p_name: "Лера", p_color: "poppy" });
    const { data: shares } = await user.client.rpc("title_shares", { p_work_id: id });
    for (const [i, friend] of friends.entries()) {
      const { data: work } = await friend.client.rpc("join_title", {
        p_code: shares[0].invite_code,
        p_name: i ? `Друг ${i}` : "Константинопольский",
        p_color: colors[i],
      });
      if (i < 6)
        await friend.client
          .from("user_library")
          .update({ personal_rating: i + 2.5 })
          .eq("work_id", work);
    }
    const [book] = await seed(friends[0]!, [
      { display_title: "Четвертьфинальная сверхвыразительность", media_type: "book" },
    ]);
    const { data: hers } = await friends[0]!.client.rpc("share_title", { p_work_id: book });
    await friends[0]!.client.rpc("invite_friend", { p_title: hers, p_user: user.id });
    const { data: invites } = await user.client.rpc("list_invites");
    // Коллекция: своя, которой уже поделились, и приглашение на чужую.
    const collectionOf = async (owner: TestUser, name: string, work: string) => {
      const { data } = await owner.client
        .from("collections")
        .insert({ name, collection_type: "manual", sort_config: { by: "position", dir: "asc" } })
        .select("id")
        .single();
      await owner.client.rpc("add_to_collection", { p_collection_id: data!.id, p_work_id: work });
      const { data: share } = await owner.client.rpc("share_collection", { p_collection: data!.id });
      return { id: data!.id as string, share: share as string };
    };
    const shelf = await collectionOf(user, "Пересмотреть", id!);
    await user.client.rpc("invite_to_collection", { p_share: shelf.share, p_user: friends[1]!.id });
    const theirs = await collectionOf(friends[0]!, "Достопримечательнейшее", book!);
    await friends[0]!.client.rpc("invite_to_collection", { p_share: theirs.share, p_user: user.id });
    const { data: wider } = await user.client.rpc("list_collection_invites");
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
      "/join/nothing",
      `/join/${invites[0].invite_code}`,
      `/join/collection/${wider[0].invite_code}`,
      `/collections/${shelf.id}`,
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
    await page.goto("/library");
    await page.getByRole("button", { name: "Список", exact: true }).click();
    await check("библиотека списком");
    await page.getByRole("button", { name: /^Действия: Доктор/ }).click();
    await page.getByRole("menuitem", { name: "Позвать друзей" }).click();
    await expect(page.getByLabel("Ссылка-приглашение")).toBeVisible();
    await backDialog();
    await check("позвать друзей");
    await page.setViewportSize({ width: 320, height: 844 });
    await check("позвать друзей 320px");
    await page.goto(`/collections/${shelf.id}`);
    await page.getByRole("button", { name: "Позвать друзей" }).click();
    await expect(page.getByLabel("Ссылка-приглашение")).toBeVisible();
    await backDialog();
    await check("позвать на коллекцию 320px");
    for (const path of [
      "/library",
      `/work/${id}`,
      `/join/${invites[0].invite_code}`,
      `/join/collection/${wider[0].invite_code}`,
      `/collections/${shelf.id}`,
    ]) {
      await page.goto(path);
      await expect(page.getByRole("heading").first()).toBeVisible();
      await page.waitForLoadState("networkidle");
      await check(`${path} 320px`);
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
