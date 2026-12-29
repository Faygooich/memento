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
let title: string;
let code: string;
let duneOfAnna: string;
let duneOfBoris: string;
let privateOfAnna: string;

const share = async (user: TestUser, workId: string) => (await call(user, "title_shares", { p_work_id: workId }))[0];
const join = (user: TestUser, args: Record<string, unknown> = {}) =>
  call(user, "join_title", { p_code: code, ...args });

beforeAll(async () => {
  [anna, boris, stranger] = await Promise.all([person("anna"), person("boris"), person("stranger")]);
  duneOfAnna = await save(
    anna,
    film(1, "Дюна", { personal_rating: 9, notes: "тайная заметка", genres: ["Фантастика"], ratings: site(8) }),
  );
  privateOfAnna = await save(anna, film(2, "Сталкер", { personal_rating: 10 }));
  await anna.client
    .from("work_ratings")
    .insert({ work_id: duneOfAnna, provider: "manual", source_name: "IMDb", kind: "audience", score: 8, scale_max: 10 })
    .throwOnError();
  title = await call(anna, "share_title", { p_work_id: duneOfAnna, p_name: "Аня", p_color: "rose" });
  code = (await share(anna, duneOfAnna)).invite_code;
  duneOfBoris = await join(boris, { p_name: "Боря", p_color: "sea" });
}, 30_000);
afterAll(() => Promise.all(users.map((u) => removeUser(stack, u))));

const marks = async (user: TestUser, ...ids: string[]) => call(user, "friend_marks", { p_work_ids: ids });

describe("приглашение на произведение", () => {
  it("заводит приглашённому свою карточку в планах, без чужого личного", async () => {
    const work = await call(boris, "get_work", { p_work_id: duneOfBoris });
    expect(work).toMatchObject({ display_title: "Дюна", status: "planned", personal_rating: null, notes: "" });
    expect(work.genres).toEqual(["Фантастика"]);
    expect(work.ratings.map((r: any) => r.source_name)).toEqual(["TMDB"]);
    expect(work).not.toHaveProperty("is_private");
    // Своя карточка, а не чужая.
    const { data } = await boris.client.from("works").select("owner_id").eq("id", duneOfBoris).single();
    expect(data!.owner_id).toBe(boris.id);
  });

  it("повторное согласие ничего не меняет", async () => {
    expect(await join(boris, { p_color: "ink" })).toBe(duneOfBoris);
    expect(await call(anna, "share_title", { p_work_id: duneOfAnna })).toBe(title);
    expect((await share(anna, duneOfAnna)).members).toMatchObject([
      { user_id: anna.id, name: "Аня", color: "rose", is_me: true },
      { user_id: boris.id, name: "Боря", color: "sea", is_me: false },
    ]);
  });

  it("узнаёт то, что у человека уже есть: по каталогу и занесённое вручную", async () => {
    const guest = await person("guest");
    const own = await save(guest, film(1, "Дюна: часть первая", { personal_rating: 4 }));
    expect(await join(guest, { p_name: "Гость", p_color: "pine" })).toBe(own);
    expect((await marks(anna, duneOfAnna))[duneOfAnna].map((m: any) => m.rating)).toEqual([4, null]);

    const manual = await save(anna, { display_title: "Солярис", release_year: 1972 });
    await call(anna, "share_title", { p_work_id: manual });
    await save(guest, { display_title: "Солярис", release_year: 2002 });
    const same = await save(guest, { display_title: "СОЛЯРИС!", release_year: 1972 });
    expect(await call(guest, "join_title", { p_code: (await share(anna, manual)).invite_code })).toBe(same);
    await call(guest, "leave_title", { p_title: title, p_user: guest.id });
  });

  it("знакомого зовут без ссылки, незнакомого нельзя", async () => {
    const work = await save(anna, film(5, "Чернобыль", { media_type: "series" }));
    const id = await call(anna, "share_title", { p_work_id: work });
    expect((await call(anna, "list_friends")).map((f: any) => f.user_id)).toContain(boris.id);
    expect(await call(stranger, "list_friends")).toEqual([]);
    await expect(call(anna, "invite_friend", { p_title: id, p_user: stranger.id })).rejects.toThrow("friend_not_found");
    await call(anna, "invite_friend", { p_title: id, p_user: boris.id });
    await call(anna, "invite_friend", { p_title: id, p_user: boris.id });
    expect((await share(anna, work)).invited).toMatchObject([{ user_id: boris.id, by_me: true }]);

    // До согласия никто ничего не видит.
    expect(await marks(anna, work)).toEqual({});
    const [invite, ...rest] = await call(boris, "list_invites");
    expect(rest).toEqual([]);
    expect(invite).toMatchObject({ display_title: "Чернобыль", from: { name: "Аня" }, title_id: id });
    await call(boris, "decline_invite", { p_title: id });
    expect(await call(boris, "list_invites")).toEqual([]);

    await call(anna, "invite_friend", { p_title: id, p_user: boris.id });
    await call(boris, "join_title", { p_code: invite.invite_code });
    expect(await call(boris, "list_invites")).toEqual([]);
    expect((await marks(anna, work))[work]).toHaveLength(1);
  });

  it("находит общее фильтром", async () => {
    const found = async (user: TestUser) =>
      (await call(user, "search_library", { p_shared: true, p_sort: "title" })).items.map((i: any) => i.display_title);
    expect(await found(boris)).toEqual(["Чернобыль", "Дюна"]);
    expect(await found(stranger)).toEqual([]);
    expect((await call(anna, "search_library")).items.map((i: any) => i.display_title)).toContain("Сталкер");
  });
});

describe("что не видно", () => {
  it("остальная библиотека, заметки и коллекции", async () => {
    const seen = await marks(boris, duneOfBoris, duneOfAnna, privateOfAnna);
    expect(Object.keys(seen)).toEqual([duneOfBoris]);
    expect(Object.keys(seen[duneOfBoris][0]).sort()).toEqual(["color", "is_me", "name", "rating", "status", "user_id"]);
    const everything = JSON.stringify([
      seen,
      await call(boris, "title_shares", { p_work_id: duneOfBoris }),
      await call(boris, "list_friends"),
      await call(boris, "preview_invite", { p_code: code }),
    ]);
    expect(everything).not.toMatch(/тайная|Сталкер|example\.test/);
  });

  it("по чужой карточке нельзя ни узнать, ни позвать", async () => {
    expect(await call(boris, "title_shares", { p_work_id: duneOfAnna })).toEqual([]);
    await expect(call(boris, "share_title", { p_work_id: privateOfAnna })).rejects.toThrow("work_not_found");
  });

  it("постороннему — только произведение и люди, и только по ссылке", async () => {
    const preview = await call(stranger, "preview_invite", { p_code: code });
    expect(preview).toMatchObject({ display_title: "Дюна", work_id: null });
    expect(JSON.stringify(preview)).not.toMatch(/rating|status|notes/);
    expect(await call(stranger, "preview_invite", { p_code: "нет" })).toBeNull();
    for (const [fn, args] of [
      ["invite_friend", { p_title: title, p_user: anna.id }],
      ["reset_title_link", { p_title: title }],
      ["leave_title", { p_title: title, p_user: anna.id }],
    ] as const)
      await expect(call(stranger, fn, args)).rejects.toThrow("share_not_found");
    await expect(call(stranger, "join_title", { p_code: "нет" })).rejects.toThrow("invite_not_found");
  });

  it("таблицы закрыты, без входа не работает ничего", async () => {
    for (const name of ["shared_titles", "shared_title_members", "shared_title_invites"]) {
      expect((await anna.client.from(name).select()).error?.code).toBe("42501");
      expect((await anonClient(stack).from(name).select()).error?.code).toBe("42501");
    }
    for (const fn of ["list_friends", "list_invites"])
      expect((await anonClient(stack).rpc(fn)).error?.code).toBe("42501");
    expect((await anonClient(stack).rpc("join_title", { p_code: code })).error?.code).toBe("42501");
    // Прежние функции отдавали бы библиотеку целиком: их больше нет.
    expect((await anna.client.rpc("list_companies")).error?.code).toBe("PGRST202");
  });
});

describe("цвета и люди", () => {
  it("цвет на произведении не повторяется, имя и цвет обязательны", async () => {
    await expect(call(boris, "set_color", { p_color: "rose" })).rejects.toThrow("color_taken");
    await expect(join(stranger, { p_name: "Х", p_color: "sea" })).rejects.toThrow("color_taken");
    await expect(join(stranger, { p_color: "ink" })).rejects.toThrow("identity_required");
    await expect(join(stranger, { p_name: "Х" })).rejects.toThrow("identity_required");
    // Неудача не оставляет карточку.
    expect((await call(stranger, "search_library")).total).toBe(0);
    for (const color of COLORS) await call(stranger, "set_color", { p_color: color });
    expect((await stranger.client.rpc("set_color", { p_color: "beige" })).error?.code).toBe("23514");
  });

  it("главный убирает людей и меняет ссылку, выйти может каждый", async () => {
    const guest = await person("guest");
    const work = await join(guest, { p_name: "Гость", p_color: "ink" });
    await expect(call(guest, "leave_title", { p_title: title, p_user: boris.id })).rejects.toThrow("only_head");
    await expect(call(guest, "reset_title_link", { p_title: title })).rejects.toThrow("only_head");
    await call(anna, "leave_title", { p_title: title, p_user: guest.id });
    await expect(join(guest)).rejects.toThrow("invite_not_found");
    // Карточка остаётся у человека, оценки друг друга больше не видны.
    expect(await marks(guest, work)).toEqual({});
    expect((await call(guest, "get_work", { p_work_id: work })).display_title).toBe("Дюна");
    code = (await share(anna, duneOfAnna)).invite_code;

    await join(guest);
    await call(guest, "leave_title", { p_title: title, p_user: guest.id });
    expect((await share(anna, duneOfAnna)).members).toHaveLength(2);
  });

  it("не больше восьми, а удалённая карточка — это выход", async () => {
    const [first, ...rest] = await Promise.all(Array.from({ length: MAX_MEMBERS + 1 }, (_, i) => person(`crowd${i}`)));
    const work = await save(first!, film(9, "Толпа"));
    const id = await call(first!, "share_title", { p_work_id: work, p_name: "0", p_color: COLORS[0] });
    const link = (await share(first!, work)).invite_code;
    const enter = (user: TestUser, i: number) =>
      call(user, "join_title", { p_code: link, p_name: String(i), p_color: COLORS[i] });
    const results = await Promise.allSettled(rest.map((user, i) => enter(user, i + 1)));
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(MAX_MEMBERS - 1);
    expect(String((results.find((r) => r.status === "rejected") as PromiseRejectedResult).reason)).toContain(
      "title_full",
    );

    await first!.client.from("works").delete().eq("id", work).throwOnError();
    const second = rest[results.findIndex((r) => r.status === "fulfilled")]!;
    const [{ work_id: own }] = (await call(second, "search_library", { p_shared: true })).items;
    expect((await share(second, own)).members).toHaveLength(MAX_MEMBERS - 1);

    // Все уходят одновременно, и пустая запись не остаётся.
    await Promise.all([first!, ...rest].map((user) => removeUser(stack, user)));
    for (const user of [first!, ...rest]) users.splice(users.indexOf(user), 1);
    const { data } = await adminClient(stack).from("shared_titles").select("id").eq("id", id);
    expect(data).toEqual([]);
  }, 30_000);
});
