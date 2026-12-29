import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { COLORS, MAX_MEMBERS } from "../../src/domain/people.ts";
import { adminClient, anonClient, createUser, localStack, removeUser, type TestUser } from "../helpers.ts";

/* eslint-disable @typescript-eslint/no-explicit-any */
const stack = localStack();
const users: TestUser[] = [];
const person = async (label: string) => {
  const user = await createUser(stack, label);
  users.push(user);
  return user;
};
const call = async (user: TestUser, fn: string, args?: Record<string, unknown>): Promise<any> => {
  const { data, error } = await user.client.rpc(fn, args);
  if (error) throw new Error(error.message);
  return data;
};
const save = async (user: TestUser, p: Record<string, unknown>): Promise<string> =>
  (await call(user, "save_work", { p: { media_type: "movie", ...p } })).work_id;
let nextId = 1;
const film = (title: string, rest: Record<string, unknown> = {}) => ({
  display_title: title,
  release_year: 2021,
  external: { provider: "tmdb", external_id: `movie/${nextId++}` },
  ...rest,
});
const shelf = async (user: TestUser, name: string, works: string[], rules: unknown = null): Promise<string> => {
  const { data } = await user.client
    .from("collections")
    .insert({
      name,
      collection_type: rules ? "smart" : "manual",
      rules,
      sort_config: { by: rules ? "added_at" : "position", dir: "asc" },
    })
    .select("id")
    .single()
    .throwOnError();
  for (const work of works) await call(user, "add_to_collection", { p_collection_id: data!.id, p_work_id: work });
  return data!.id;
};
const shareOf = (user: TestUser, collection: string) => call(user, "collection_share", { p_collection: collection });
const inside = async (user: TestUser, collection: string): Promise<any[]> =>
  (await call(user, "search_library", { p_collection: collection, p_sort: "position", p_dir: "asc" })).items;
const titles = async (user: TestUser, collection: string) =>
  (await inside(user, collection)).map((i) => i.display_title);
const marks = (user: TestUser, ids: string[]) => call(user, "friend_marks", { p_work_ids: ids });
const preview = (user: TestUser, code: string) => call(user, "preview_shared_collection", { p_code: code });
const offered = async (user: TestUser, code: string) =>
  (await preview(user, code)).titles.map((t: any) => t.display_title);

let anna: TestUser;
let boris: TestUser;
let works: string[];
let secret: string;
let list: string;
let code: string;
const dune = film("Дюна", { personal_rating: 9, notes: "тайная заметка" });

/** Полка Ани из трёх произведений; Боря уже вёл одно из них сам. */
beforeAll(async () => {
  [anna, boris] = await Promise.all([person("anna"), person("boris")]);
  works = [
    await save(anna, dune),
    await save(anna, film("Аватар", { personal_rating: 3 })),
    await save(anna, { display_title: "Рукопись", media_type: "book", personal_rating: 10 }),
  ];
  secret = await save(anna, film("Сталкер", { personal_rating: 10 }));
  list = await shelf(anna, "На зиму", works);
  await save(boris, { ...dune, display_title: "Дюна: часть первая", personal_rating: 6, notes: "" });
  await call(anna, "share_collection", { p_collection: list, p_name: "Аня", p_color: "rose" });
  code = (await shareOf(anna, list)).invite_code;
}, 30_000);
afterAll(() => Promise.all(users.map((u) => removeUser(stack, u))));

describe("коллекция целиком", () => {
  it("до согласия видно, на что зовут, но не оценки", async () => {
    const seen = await preview(boris, code);
    expect(seen).toMatchObject({ name: "На зиму", collection_id: null, members: [{ name: "Аня", color: "rose" }] });
    expect(seen.titles.map((t: any) => t.display_title)).toEqual(["Дюна", "Аватар", "Рукопись"]);
    expect(JSON.stringify(seen)).not.toMatch(/rating|status|notes|Сталкер|тайная|example\.test/);
    expect(await marks(anna, works)).toEqual({});
    expect(await preview(boris, "нет")).toBeNull();
  });

  it("одно согласие даёт свою коллекцию и оценки друг друга на каждом произведении", async () => {
    const own = await call(boris, "join_collection", { p_code: code, p_name: "Боря", p_color: "sea" });
    const items = await inside(boris, own);
    // Порядок хозяйки; Дюна — та карточка, что уже была.
    expect(items.map((i) => [i.display_title, i.status, i.personal_rating])).toEqual([
      ["Дюна: часть первая", "planned", 6],
      ["Аватар", "planned", null],
      ["Рукопись", "planned", null],
    ]);
    expect((await call(boris, "search_library")).total).toBe(3);
    const { data } = await boris.client.from("collections").select("name, collection_type").eq("id", own).single();
    expect(data).toEqual({ name: "На зиму", collection_type: "manual" });

    const hers = await marks(anna, [...works, secret]);
    expect(works.map((id) => hers[id]?.[0].rating)).toEqual([6, null, null]);
    expect(hers).not.toHaveProperty(secret);
    const his = await marks(
      boris,
      items.map((i) => i.work_id),
    );
    expect(items.map((i) => his[i.work_id][0].rating)).toEqual([9, 3, 10]);
    expect(JSON.stringify(his)).not.toMatch(/тайная/);

    // Второй раз — то же самое, без копий.
    expect(await call(boris, "join_collection", { p_code: code })).toBe(own);
    expect((await call(boris, "list_collections")).length).toBe(1);
    expect(await call(anna, "share_collection", { p_collection: list })).toBe((await shareOf(anna, list)).id);
    expect((await shareOf(boris, own)).members.map((m: any) => m.name)).toEqual(["Боря", "Аня"]);
  });

  it("знакомого зовут кнопкой, и у него одно приглашение, а не по одному на произведение", async () => {
    const smart = await shelf(anna, "Десятки", [], {
      match: "all",
      conditions: [{ field: "personal_rating", op: "gte", value: 10 }],
    });
    const id = await call(anna, "share_collection", { p_collection: smart });
    await call(anna, "invite_to_collection", { p_share: id, p_user: boris.id });
    await call(anna, "invite_to_collection", { p_share: id, p_user: boris.id });
    expect((await shareOf(anna, smart)).invited).toMatchObject([{ user_id: boris.id, by_me: true }]);
    const invites = await call(boris, "list_collection_invites");
    expect(invites).toMatchObject([{ name: "Десятки", count: 2, is_update: false, from: { name: "Аня" } }]);
    expect(await call(boris, "list_invites")).toEqual([]);
    await call(boris, "decline_collection_invite", { p_share: id });
    expect(await call(boris, "list_collection_invites")).toEqual([]);

    await call(anna, "invite_to_collection", { p_share: id, p_user: boris.id });
    const own = await call(boris, "join_collection", { p_code: invites[0].invite_code });
    // Рукопись была общей и раньше; умная коллекция приходит обычной.
    expect(await titles(boris, own)).toEqual(["Рукопись", "Сталкер"]);
    expect(await call(boris, "list_collection_invites")).toEqual([]);
    await call(anna, "leave_collection", { p_share: id, p_user: anna.id });
    // Рукопись была и в первой коллекции: вышла — значит, вышла. Возвращаем на место.
    await call(anna, "refresh_shared_collection", { p_collection: list });
  });

  it("новое в коллекции уходит друзьям, только когда хозяйка обновит состав", async () => {
    const guest = await person("guest");
    const own = await call(guest, "join_collection", { p_code: code, p_name: "Гость", p_color: "pine" });
    const [first] = await inside(guest, own);
    await call(guest, "leave_title", {
      p_title: (await call(guest, "title_shares", { p_work_id: first.work_id }))[0].id,
      p_user: guest.id,
    });
    expect((await shareOf(anna, list)).changed).toBe(false);

    const added = await save(anna, film("Прибытие", { personal_rating: 8 }));
    await call(anna, "add_to_collection", { p_collection_id: list, p_work_id: added });
    await anna.client.from("collection_items").delete().match({ collection_id: list, work_id: works[1] });
    expect((await shareOf(anna, list)).changed).toBe(true);
    expect((await shareOf(guest, own)).changed).toBe(false);
    expect(await offered(boris, code)).not.toContain("Прибытие");
    expect(await call(guest, "list_collection_invites")).toEqual([]);

    await expect(call(guest, "refresh_shared_collection", { p_collection: own })).rejects.toThrow("only_head");
    await call(anna, "refresh_shared_collection", { p_collection: list });
    const share = await shareOf(anna, list);
    expect(share).toMatchObject({ changed: false, invited: [] });
    expect(share.members).toHaveLength(3);
    // Предлагают только новое: Дюна, с которой гость ушёл сам, не возвращается.
    expect(await call(guest, "list_collection_invites")).toMatchObject([{ count: 1, is_update: true }]);
    expect(await offered(guest, code)).toEqual(["Прибытие"]);
    expect(await call(guest, "join_collection", { p_code: code })).toBe(own);
    expect(await titles(guest, own)).toEqual(["Дюна", "Аватар", "Рукопись", "Прибытие"]);
    expect((await marks(anna, [added]))[added]).toHaveLength(1);
    expect((await marks(anna, [works[0]!]))[works[0]!]).toHaveLength(1);

    // Отказ от нового — это ответ: больше не предлагаем, но человек остаётся.
    await call(boris, "decline_collection_invite", { p_share: share.id });
    expect(await offered(boris, code)).toEqual([]);
    expect((await shareOf(anna, list)).members).toHaveLength(3);
  });
});

describe("кто может", () => {
  it("посторонний ничего не узнаёт и не меняет", async () => {
    const stranger = await person("stranger");
    const { id } = await shareOf(anna, list);
    expect(await shareOf(stranger, list)).toBeNull();
    await expect(call(stranger, "share_collection", { p_collection: list })).rejects.toThrow("collection_not_found");
    for (const [fn, args] of [
      ["invite_to_collection", { p_share: id, p_user: anna.id }],
      ["reset_collection_link", { p_share: id }],
      ["leave_collection", { p_share: id, p_user: anna.id }],
    ] as const)
      await expect(call(stranger, fn, args)).rejects.toThrow("collection_share_not_found");
    await expect(call(stranger, "join_collection", { p_code: "нет" })).rejects.toThrow("invite_not_found");
    await expect(call(anna, "invite_to_collection", { p_share: id, p_user: stranger.id })).rejects.toThrow(
      "friend_not_found",
    );
    // Занятый цвет отменяет всё сразу: ни карточек, ни коллекции.
    await expect(call(stranger, "join_collection", { p_code: code, p_name: "Х", p_color: "rose" })).rejects.toThrow(
      "color_taken",
    );
    expect((await call(stranger, "search_library")).total).toBe(0);
    expect(await call(stranger, "list_collections")).toEqual([]);
  });

  it("таблицы и внутренние функции закрыты, без входа не работает ничего", async () => {
    for (const name of [
      "shared_collections",
      "shared_collection_members",
      "shared_collection_titles",
      "shared_collection_invites",
    ]) {
      expect((await anna.client.from(name).select()).error?.code).toBe("42501");
      expect((await anonClient(stack).from(name).select()).error?.code).toBe("42501");
    }
    expect((await anonClient(stack).rpc("list_collection_invites")).error?.code).toBe("42501");
    for (const fn of ["preview_shared_collection", "join_collection"])
      expect((await anonClient(stack).rpc(fn, { p_code: code })).error?.code).toBe("42501");
  });

  it("пустой и слишком большой не поделиться", async () => {
    const empty = await shelf(anna, "Пусто", []);
    await expect(call(anna, "share_collection", { p_collection: empty })).rejects.toThrow("collection_empty");
    expect(await shareOf(anna, empty)).toBeNull();
  });

  it("убранный из коллекции теряет всё общее в ней и не вернётся по прежним ссылкам", async () => {
    const guest = await person("guest");
    const own = await call(guest, "join_collection", { p_code: code, p_name: "Гость 2", p_color: "ink" });
    const { id } = await shareOf(anna, list);
    const mine = (await inside(guest, own)).map((i) => i.work_id);
    const single = (await call(guest, "title_shares", { p_work_id: mine[0] }))[0].invite_code;
    expect(Object.keys(await marks(guest, mine))).toHaveLength(mine.length);
    await expect(call(guest, "leave_collection", { p_share: id, p_user: boris.id })).rejects.toThrow("only_head");

    await call(anna, "leave_collection", { p_share: id, p_user: guest.id });
    expect(await marks(guest, mine)).toEqual({});
    expect(await titles(guest, own)).toHaveLength(mine.length);
    await expect(call(guest, "join_collection", { p_code: code })).rejects.toThrow("invite_not_found");
    await expect(call(guest, "join_title", { p_code: single })).rejects.toThrow("invite_not_found");
    code = (await shareOf(anna, list)).invite_code;
  });

  it("убранный с одного произведения не возвращается на него через коллекцию", async () => {
    const guest = await person("guest");
    const own = await call(guest, "join_collection", { p_code: code, p_name: "Гость 3", p_color: "coffee" });
    const mine = (await inside(guest, own)).map((i) => i.work_id);
    const [title] = await call(anna, "title_shares", { p_work_id: works[0] });
    await call(anna, "leave_title", { p_title: title.id, p_user: guest.id });
    await expect(call(guest, "join_collection", { p_code: code })).rejects.toThrow("invite_not_found");
    expect(await shareOf(guest, own)).toBeNull();
    // Остальное общее осталось.
    expect(Object.keys(await marks(guest, mine))).toHaveLength(mine.length - 1);
  });

  it("не больше восьми, заполненное произведение пропускается", async () => {
    const crowd = await Promise.all(Array.from({ length: MAX_MEMBERS + 2 }, (_, i) => person(`crowd${i}`)));
    const [first, ...rest] = crowd as [TestUser, ...TestUser[]];
    const [full, free] = [await save(first, film("Полно")), await save(first, film("Свободно"))];
    await call(first, "share_title", { p_work_id: full, p_name: "0", p_color: COLORS[0] });
    const link = (await call(first, "title_shares", { p_work_id: full }))[0].invite_code;
    for (const [i, user] of rest.slice(0, MAX_MEMBERS - 1).entries())
      await call(user, "join_title", { p_code: link, p_name: String(i + 1), p_color: COLORS[i + 1] });

    const both = await shelf(first, "Обе", [full, free]);
    await call(first, "share_collection", { p_collection: both });
    const pass = (await shareOf(first, both)).invite_code;
    const late = rest.at(-2)!;
    expect(await offered(late, pass)).toEqual(["Свободно"]);
    expect(
      await titles(late, await call(late, "join_collection", { p_code: pass, p_name: "Л", p_color: COLORS[9] })),
    ).toEqual(["Свободно"]);
    // Одновременно вступают все остальные: места хватает шестерым.
    const results = await Promise.allSettled(
      [...rest.slice(0, MAX_MEMBERS - 1), rest.at(-1)!].map((user, i) =>
        call(user, "join_collection", { p_code: pass, p_name: String(i + 1), p_color: COLORS[i + 1] }),
      ),
    );
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(MAX_MEMBERS - 2);

    const { id } = await shareOf(first, both);
    await Promise.all(crowd.map((user) => removeUser(stack, user)));
    for (const user of crowd) users.splice(users.indexOf(user), 1);
    const { data } = await adminClient(stack).from("shared_collections").select("id").eq("id", id);
    expect(data).toEqual([]);
  }, 30_000);
});
