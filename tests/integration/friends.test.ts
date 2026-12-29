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
const film = (id: number, title: string, rest: Record<string, unknown> = {}) => ({
  display_title: title,
  release_year: 2021,
  external: { provider: "tmdb", external_id: `movie/${id}` },
  ...rest,
});
const site = (score: number) => [
  { provider: "tmdb", source_name: "TMDB", kind: "audience", score, scale_max: 10, vote_count: 9 },
];

let anna: TestUser;
let boris: TestUser;
let stranger: TestUser;
let company: string;
let code: string;
let hidden: string;
let duneOfAnna: string;
let duneOfBoris: string;
let onlyAnna: string;

beforeAll(async () => {
  [anna, boris, stranger] = await Promise.all([person("anna"), person("boris"), person("stranger")]);
  company = await call(anna, "create_company", { p_title: "Кухня", p_name: "Аня", p_color: "rose" });
  code = (await call(anna, "list_companies"))[0].invite_code;
  await call(boris, "join_company", { p_code: code, p_name: "Боря", p_color: "sea" });

  duneOfAnna = await save(anna, film(1, "Дюна", { personal_rating: 9, notes: "тайная заметка", ratings: site(8) }));
  duneOfBoris = await save(boris, film(1, "Дюна", { personal_rating: 5, ratings: site(8) }));
  onlyAnna = await save(anna, film(2, "Сталкер", { status: "completed", genres: ["Драма"], personal_rating: 10 }));
  hidden = await save(anna, film(3, "Стыдное", { personal_rating: 10 }));
  await anna.client.from("user_library").update({ is_private: true }).eq("work_id", hidden).throwOnError();
  // Та же картина, занесённая вручную, и одноимённая другого года.
  await save(anna, film(4, "Солярис", { release_year: 1972, personal_rating: 8 }));
  await save(boris, { display_title: "СОЛЯРИС!", release_year: 1972, personal_rating: 7 });
  await save(boris, { display_title: "Солярис", release_year: 2002, status: "planned" });
}, 30_000);
afterAll(() => Promise.all(users.map((u) => removeUser(stack, u))));

const table = (user: TestUser, args = {}) => call(user, "company_table", { p_company: company, ...args });
const titles = async (user: TestUser, args = {}) => (await table(user, args)).items.map((i: any) => i.display_title);

describe("общая таблица", () => {
  it("сводит одно произведение разных людей в строку", async () => {
    const { total, items } = await table(anna);
    expect(total).toBe(4);
    const dune = items.find((i: any) => i.display_title === "Дюна");
    expect(dune).toMatchObject({ work_id: duneOfAnna, is_mine: true, average: 7, spread: 4, audience: 8 });
    expect(new Map(dune.marks.map((m: any) => [m.user_id, m.rating]))).toEqual(
      new Map([
        [anna.id, 9],
        [boris.id, 5],
      ]),
    );
  });
  it("ручная карточка примыкает к записи каталога того же года, но не другого", async () => {
    const solaris = (await table(boris, { p_query: "солярис", p_sort: "year", p_dir: "asc" })).items;
    expect(solaris.map((i: any) => [i.release_year, i.marks.length])).toEqual([
      [1972, 2],
      [2002, 1],
    ]);
  });
  it("показывает общее и новое для меня, сортирует по спорности", async () => {
    expect(new Set(await titles(boris, { p_show: "common" }))).toEqual(new Set(["Дюна", "СОЛЯРИС!"]));
    expect(await titles(boris, { p_show: "new" })).toEqual(["Сталкер"]);
    expect((await titles(boris, { p_sort: "spread" }))[0]).toBe("Дюна");
    expect(await titles(boris, { p_sort: "title", p_dir: "asc", p_limit: 1, p_offset: 1 })).toEqual(["Солярис"]);
    expect(await titles(boris, { p_types: ["game"] })).toEqual([]);
  });
  it("считает, насколько сходятся вкусы между собой и с сайтами", async () => {
    const people = await call(anna, "company_people", { p_company: company });
    expect(people[boris.id]).toMatchObject({ rated: 2, average: 6, common: 2, distance: 2.5, sites_lean: -3 });
    expect(people[anna.id]).toMatchObject({ rated: 3, average: 9, common: 0, sites_common: 1, sites_lean: 1 });
  });
  it("отдаёт оценки друзей к моей карточке", async () => {
    const marks = await call(boris, "friend_marks", { p_work_ids: [duneOfBoris] });
    expect(marks).toEqual({
      [duneOfBoris]: [{ user_id: anna.id, name: "Аня", color: "rose", status: "planned", rating: 9 }],
    });
    // Чужой номер ничего не раскрывает: ответ бывает только о своих карточках.
    expect(await call(boris, "friend_marks", { p_work_ids: [duneOfAnna] })).toEqual({});
  });
  it("карточку друга можно взять себе без его личных данных", async () => {
    const payload = await call(boris, "shared_work", { p_work_id: onlyAnna });
    expect(payload).toMatchObject({
      display_title: "Сталкер",
      genres: ["Драма"],
      external: { external_id: "movie/2" },
    });
    for (const field of ["notes", "personal_rating", "status"]) expect(payload).not.toHaveProperty(field);
    const copy = await save(boris, payload);
    expect(await call(boris, "get_work", { p_work_id: copy })).toMatchObject({
      personal_rating: null,
      genres: ["Драма"],
      is_private: false,
    });
    await boris.client.from("works").delete().eq("id", copy).throwOnError();
  });
});

describe("что остаётся личным", () => {
  it("скрытое видит только хозяин, а строки из одного скрытого нет ни у кого", async () => {
    expect(await titles(boris)).not.toContain("Стыдное");
    expect(await titles(anna)).not.toContain("Стыдное");
    await expect(call(boris, "shared_work", { p_work_id: hidden })).rejects.toThrow("work_not_found");
    const twin = await save(boris, film(3, "Стыдное", { personal_rating: 4 }));
    expect((await table(boris, { p_query: "стыдное" })).items[0]).toMatchObject({ average: 4, marks: [{ rating: 4 }] });
    expect(await call(boris, "friend_marks", { p_work_ids: [twin] })).toEqual({});
    // Хозяин видит своё с пометкой, в среднюю оно не входит.
    const mine = (await table(anna, { p_query: "стыдное" })).items[0];
    expect(mine).toMatchObject({ average: 4, spread: null });
    expect(mine.marks).toContainEqual(expect.objectContaining({ user_id: anna.id, is_private: true }));
    await boris.client.from("works").delete().eq("id", twin).throwOnError();
  });
  it("заметки не уходят ни одной функцией", async () => {
    const seen = await Promise.all([
      table(boris),
      call(boris, "company_people", { p_company: company }),
      call(boris, "friend_marks", { p_work_ids: [duneOfBoris] }),
      call(boris, "shared_work", { p_work_id: duneOfAnna }),
      call(boris, "list_companies"),
    ]);
    expect(JSON.stringify(seen)).not.toContain("тайная заметка");
  });
  it("прямой доступ к таблицам друзей по-прежнему закрыт", async () => {
    for (const name of ["works", "user_library", "library_entries", "work_ratings"]) {
      const owner = name === "user_library" || name === "library_entries" ? "user_id" : "owner_id";
      expect((await boris.client.from(name).select("*").eq(owner, anna.id)).data, name).toEqual([]);
    }
    expect((await boris.client.from("profiles").select("id")).data).toEqual([{ id: boris.id }]);
    await boris.client.from("user_library").update({ is_private: false }).eq("work_id", hidden);
    expect((await call(anna, "get_work", { p_work_id: hidden })).is_private).toBe(true);
    for (const name of ["companies", "company_members"])
      expect((await boris.client.from(name).select("*")).error?.code, name).toBe("42501");
  });
  it("посторонний не узнаёт ничего", async () => {
    for (const [fn, args] of [
      ["company_table", { p_company: company }],
      ["company_people", { p_company: company }],
      ["rename_company", { p_company: company, p_title: "x" }],
      ["reset_invite", { p_company: company }],
      ["remove_member", { p_company: company, p_user: anna.id }],
      ["remove_member", { p_company: company, p_user: stranger.id }],
    ] as const)
      await expect(call(stranger, fn, args), fn).rejects.toThrow("company_not_found");
    await expect(call(stranger, "shared_work", { p_work_id: duneOfAnna })).rejects.toThrow("work_not_found");
    expect(await call(stranger, "friend_marks", { p_work_ids: [duneOfAnna] })).toEqual({});
    expect(await call(stranger, "list_companies")).toEqual([]);
    expect(await call(stranger, "preview_company", { p_code: "нет такого" })).toBeNull();
  });
  it("без входа закрыто всё", async () => {
    const anon = anonClient(stack);
    for (const [fn, args] of [
      ["list_companies", {}],
      ["preview_company", { p_code: code }],
      ["join_company", { p_code: code, p_name: "x", p_color: "ink" }],
      ["company_table", { p_company: company }],
      ["friend_marks", { p_work_ids: [duneOfAnna] }],
      ["shared_work", { p_work_id: duneOfAnna }],
    ] as const)
      expect((await anon.rpc(fn, args)).error?.code, fn).toBe("42501");
  });
});

describe("компания", () => {
  it("цвет внутри компании не повторяется, список цветов совпадает с базой", async () => {
    await expect(call(boris, "set_color", { p_color: "rose" })).rejects.toThrow("color_taken");
    await expect(call(stranger, "join_company", { p_code: code, p_name: "Х", p_color: "sea" })).rejects.toThrow(
      "color_taken",
    );
    await expect(call(stranger, "join_company", { p_code: code, p_name: " ", p_color: "ink" })).rejects.toThrow(
      "identity_required",
    );
    for (const color of COLORS) await call(stranger, "set_color", { p_color: color });
    expect((await stranger.client.rpc("set_color", { p_color: "beige" })).error?.code).toBe("23514");
    expect((await stranger.client.from("profiles").update({ color: "rose" }).eq("id", stranger.id)).error?.code).toBe(
      "42501",
    );
  });
  it("управляет только главный; убранный теряет доступ и старую ссылку", async () => {
    const guest = await person("guest");
    await call(guest, "join_company", { p_code: code, p_name: "Гость", p_color: "ink" });
    await call(guest, "join_company", { p_code: code, p_name: "Гость", p_color: "ink" });
    expect((await call(guest, "list_companies"))[0]).toMatchObject({ is_head: false, members: { length: 3 } });
    for (const [fn, args] of [
      ["rename_company", { p_title: "x" }],
      ["reset_invite", {}],
      ["remove_member", { p_user: anna.id }],
    ] as const)
      await expect(call(guest, fn, { p_company: company, ...args }), fn).rejects.toThrow("only_head");
    await call(anna, "remove_member", { p_company: company, p_user: guest.id });
    await expect(call(guest, "company_table", { p_company: company })).rejects.toThrow("company_not_found");
    await expect(call(guest, "join_company", { p_code: code, p_name: "Гость", p_color: "ink" })).rejects.toThrow(
      "invite_not_found",
    );
  });
  it("не больше восьми человек; главным становится следующий, пустая компания исчезает", async () => {
    const crowd = await Promise.all(Array.from({ length: MAX_MEMBERS }, (_, i) => person(`crowd${i}`)));
    const [first, second] = crowd as [TestUser, TestUser];
    const id = await call(first, "create_company", { p_title: "Толпа", p_name: "0", p_color: COLORS[0] });
    const link = (await call(first, "list_companies"))[0].invite_code;
    const join = (user: TestUser, i: number) =>
      call(user, "join_company", { p_code: link, p_name: String(i), p_color: COLORS[i] });
    await join(second, 1);
    await Promise.all(crowd.slice(2).map((user, i) => join(user, i + 2)));
    await expect(join(stranger, 9)).rejects.toThrow("company_full");
    // Удаление аккаунта — тоже выход.
    await call(first, "delete_own_account");
    expect((await call(second, "list_companies"))[0].is_head).toBe(true);
    for (const user of crowd.slice(1)) await call(user, "remove_member", { p_company: id, p_user: user.id });
    const left = await adminClient(stack).from("companies").select("id").eq("id", id).throwOnError();
    expect(left.data).toEqual([]);
  });
});
