import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createUser, localStack, removeUser, type TestUser } from "../helpers.ts";

const stack = localStack();
let user: TestUser;
let db: SupabaseClient;

beforeAll(async () => {
  user = await createUser(stack, "library");
  db = user.client;
});
beforeEach(async () => {
  expect((await db.rpc("delete_library_data")).error).toBeNull();
});
afterAll(() => removeUser(stack, user));

async function rpc<T>(name: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await db.rpc(name, args);
  if (error) throw new Error(`${name}: ${error.message}`);
  return data as T;
}
interface Page {
  total: number;
  items: { work_id: string; display_title: string }[];
}
const save = async (payload: Record<string, unknown>) =>
  (
    await rpc<{ work_id: string }>("save_work", {
      p: { media_type: "movie", display_title: "Без названия", ...payload },
    })
  ).work_id;
const titles = async (args: Record<string, unknown>) =>
  (await rpc<Page>("search_library", args)).items.map((i) => i.display_title);
const getWork = (id: string) => rpc<Record<string, any>>("get_work", { p_work_id: id }); // eslint-disable-line @typescript-eslint/no-explicit-any

const dune = {
  media_type: "movie",
  display_title: "Дюна",
  original_title: "Dune",
  alt_titles: ["Dune: Part One"],
  release_date: "2021-09-15",
  genres: ["Фантастика", "Приключения"],
  people: [{ name: "Дени Вильнёв", role: "director" }],
  external: { provider: "tmdb", external_id: "movie/438631", source_url: "https://www.themoviedb.org/movie/438631" },
  ratings: [{ provider: "tmdb", source_name: "TMDB", kind: "audience", score: 7.8, scale_max: 10, vote_count: 12000 }],
};

describe("создание", () => {
  it("сохраняет всё одной операцией и выводит год из даты", async () => {
    const id = await save({ ...dune, status: "completed", personal_rating: 8.5, notes: "строка 1\nстрока 2" });
    expect(await getWork(id)).toMatchObject({
      display_title: "Дюна",
      release_year: 2021,
      genres: ["Приключения", "Фантастика"],
      alt_titles: ["Dune: Part One"],
      status: "completed",
      personal_rating: 8.5,
      notes: "строка 1\nстрока 2",
      people: [{ name: "Дени Вильнёв", role: "director" }],
      external_ids: [{ provider: "tmdb", external_id: "movie/438631" }],
      ratings: [{ score: 7.8, vote_count: 12000 }],
    });
  });
  it("работает с минимумом данных", async () => {
    expect(await getWork(await save({ display_title: "Самиздат", media_type: "book" }))).toMatchObject({
      cover_url: null,
      description: null,
      release_year: null,
      personal_rating: null,
      status: "planned",
      notes: "",
      genres: [],
      people: [],
      ratings: [],
    });
  });
  it("не создаёт дубликат: повтор, параллельная отправка, тот же id", async () => {
    const results = await Promise.all(
      Array.from({ length: 5 }, () => rpc<{ work_id: string; created: boolean }>("save_work", { p: dune })),
    );
    expect(new Set(results.map((r) => r.work_id)).size).toBe(1);
    expect(results.filter((r) => r.created)).toHaveLength(1);
    const id = crypto.randomUUID();
    await Promise.all([save({ id, display_title: "Ручное" }), save({ id, display_title: "Ручное" })]);
    expect((await rpc<Page>("search_library")).total).toBe(2);
  });
  it("в списке стоит оценка связанного каталога, а не критиков и не внесённая вручную", async () => {
    const igdb = (kind: string, score: number) => ({
      provider: "igdb",
      source_name: kind,
      kind,
      score,
      scale_max: 100,
    });
    const game = await save({
      display_title: "Ведьмак 3",
      media_type: "game",
      external: { provider: "igdb", external_id: "1942" },
      ratings: [igdb("critics", 92), igdb("audience", 94)],
    });
    const manual = { provider: "manual", source_name: "IMDb", kind: "audience", score: 1, scale_max: 10 };
    await user.client
      .from("work_ratings")
      .insert({ ...manual, work_id: game })
      .throwOnError();
    const book = await save({ display_title: "Самиздат", media_type: "book" });
    await user.client
      .from("work_ratings")
      .insert({ ...manual, work_id: book })
      .throwOnError();
    const { items } = await rpc<{ items: { work_id: string; site_rating: unknown }[] }>("search_library", {});
    expect(Object.fromEntries(items.map((i) => [i.work_id, i.site_rating]))).toEqual({
      [game]: { provider: "igdb", score: 94, scale_max: 100 },
      [book]: null,
    });
  });
  it("при ошибке не оставляет следов", async () => {
    await expect(save({ ...dune, people: [{ name: "X", role: "wizard" }] })).rejects.toThrow();
    expect((await rpc<Page>("search_library")).total).toBe(0);
  });
  it("разные экранизации не склеиваются, похожие показываются", async () => {
    await save(dune);
    await save({ ...dune, release_date: "1984-12-14", external: { provider: "tmdb", external_id: "movie/841" } });
    expect(await rpc<unknown[]>("find_similar", { p_title: "ДЮНА!", p_media_type: "movie" })).toHaveLength(2);
    expect(await rpc<unknown[]>("find_similar", { p_title: "dune part one", p_media_type: "movie" })).toHaveLength(2);
    expect(await rpc<unknown[]>("find_similar", { p_title: "Дюна", p_media_type: "book" })).toHaveLength(0);
  });
});

describe("проверка данных на стороне базы", () => {
  it.each([0.5, 10.5, 7.3, -1])("отклоняет оценку %s", async (personal_rating) => {
    await expect(save({ personal_rating })).rejects.toThrow();
  });
  it.each([1, 5.5, 10])("принимает оценку %s", async (personal_rating) => {
    expect((await getWork(await save({ personal_rating }))).personal_rating).toBe(personal_rating);
  });
  it.each([
    { status: "watching" },
    { media_type: "podcast" },
    { display_title: "   " },
    { cover_url: "javascript:alert(1)" },
    { cover_url: "http://insecure.example/x.jpg" },
    { ratings: [{ provider: "x_y", source_name: "X", kind: "critics", score: 11, scale_max: 10 }] },
  ])("отклоняет %j", async (patch) => {
    await expect(save(patch)).rejects.toThrow();
  });
});

describe("личные данные", () => {
  it("статус, оценка и заметка сохраняются независимо", async () => {
    const id = await save(dune);
    await db.from("user_library").update({ status: "in_progress" }).eq("work_id", id).throwOnError();
    await db.from("user_library").update({ personal_rating: 9 }).eq("work_id", id).throwOnError();
    await db.from("user_library").update({ notes: "<b>не html</b>\n\n— да" }).eq("work_id", id).throwOnError();
    expect(await getWork(id)).toMatchObject({
      status: "in_progress",
      personal_rating: 9,
      notes: "<b>не html</b>\n\n— да",
    });
  });
  it("обновление из источника не трогает личное и исправленные поля", async () => {
    const collection = (
      await db
        .from("collections")
        .insert({ name: "К", collection_type: "manual", sort_config: { by: "position", dir: "asc" } })
        .select("id")
        .single()
        .throwOnError()
    ).data!.id;
    const id = await save({
      ...dune,
      status: "completed",
      personal_rating: 9,
      notes: "моё",
      collection_ids: [collection],
    });
    await rpc("update_work", { p_work_id: id, p_patch: { display_title: "Моя Дюна", genres: ["Песок"] } });
    await db
      .from("work_ratings")
      .insert({
        work_id: id,
        provider: "manual",
        source_name: "Журнал",
        kind: "critics",
        score: 80,
        scale_max: 100,
        vote_count: 5,
      })
      .throwOnError();
    const before = await getWork(id);

    await rpc("apply_metadata", {
      p_work_id: id,
      p: {
        ...dune,
        display_title: "Dune (новое)",
        description: "Новое описание",
        genres: ["Боевик"],
        ratings: [
          { provider: "tmdb", source_name: "TMDB", kind: "audience", score: 8, scale_max: 10, vote_count: 13000 },
        ],
      },
    });
    const after = await getWork(id);
    expect(after).toMatchObject({
      display_title: "Моя Дюна",
      genres: ["Песок"],
      description: "Новое описание",
      status: "completed",
      personal_rating: 9,
      notes: "моё",
      collections: [{ id: collection }],
      added_at: before.added_at,
      updated_at: before.updated_at,
    });
    expect(after.ratings.map((r: { source_name: string; score: number }) => [r.source_name, r.score])).toEqual([
      ["Журнал", 80],
      ["TMDB", 8],
    ]);
  });
  it("смена совпадения заменяет метаданные, но не личное", async () => {
    const id = await save({ ...dune, personal_rating: 7 });
    const lynch = {
      ...dune,
      description: null,
      release_date: "1984-12-14",
      external: { provider: "tmdb", external_id: "movie/841" },
      people: [],
      ratings: [],
    };
    await expect(rpc("apply_metadata", { p_work_id: id, p: lynch })).rejects.toThrow("source_mismatch");
    await rpc("apply_metadata", { p_work_id: id, p: lynch, p_relink: true });
    expect(await getWork(id)).toMatchObject({
      release_year: 1984,
      personal_rating: 7,
      people: [],
      ratings: [],
      external_ids: [{ external_id: "movie/841" }],
    });
    await save(dune);
    await expect(rpc("apply_metadata", { p_work_id: id, p: dune, p_relink: true })).rejects.toThrow(
      "already_in_library",
    );
  });
  it("исправленный год переживает обновление", async () => {
    const id = await save(dune);
    await rpc("update_work", { p_work_id: id, p_patch: { release_date: null, release_year: 2020 } });
    await rpc("apply_metadata", { p_work_id: id, p: dune });
    expect(await getWork(id)).toMatchObject({ release_year: 2020, release_date: null });
  });
});

describe("поиск, фильтры, сортировка", () => {
  beforeEach(async () => {
    await save({ ...dune, personal_rating: 9, status: "completed" });
    await save({
      display_title: "Ёлки",
      release_year: 2010,
      genres: ["Комедия"],
      personal_rating: 4,
      status: "dropped",
    });
    await save({
      display_title: "Арканум",
      media_type: "game",
      release_year: 2001,
      genres: ["Ролевая игра", "Фантастика"],
    });
    await save({ display_title: "Яма", media_type: "book" });
  });
  it("ищет по всем названиям без учёта регистра и ё; спецсимволы безвредны", async () => {
    expect(await titles({ p_query: "part ONE" })).toEqual(["Дюна"]);
    expect(await titles({ p_query: "елки" })).toEqual(["Ёлки"]);
    expect(await titles({ p_query: "%" })).toHaveLength(4);
    expect(await titles({ p_query: "'; drop table works; --" })).toEqual([]);
  });
  it("фильтры работают совместно", async () => {
    expect(
      await titles({
        p_genres: ["фантастика"],
        p_types: ["movie"],
        p_rating_min: 8,
        p_statuses: ["completed"],
        p_year_from: 2020,
      }),
    ).toEqual(["Дюна"]);
    expect(await titles({ p_genres: ["фантастика"], p_types: ["movie"], p_rating_max: 8 })).toEqual([]);
    expect(await titles({ p_unrated: true, p_sort: "title", p_dir: "asc" })).toEqual(["Арканум", "Яма"]);
  });
  it("сортирует; пустые значения всегда в конце, ё рядом с е", async () => {
    expect(await titles({ p_sort: "title", p_dir: "asc" })).toEqual(["Арканум", "Дюна", "Ёлки", "Яма"]);
    expect(await titles({ p_sort: "title", p_dir: "desc" })).toEqual(["Яма", "Ёлки", "Дюна", "Арканум"]);
    expect(await titles({ p_sort: "year", p_dir: "asc" })).toEqual(["Арканум", "Ёлки", "Дюна", "Яма"]);
    expect(await titles({ p_sort: "year", p_dir: "desc" })).toEqual(["Дюна", "Ёлки", "Арканум", "Яма"]);
    expect((await titles({ p_sort: "rating", p_dir: "desc" })).slice(0, 2)).toEqual(["Дюна", "Ёлки"]);
    await expect(rpc("search_library", { p_sort: "title; drop" })).rejects.toThrow("invalid_sort");
  });
  it("страницы не пересекаются, общее число верно и за пределами выдачи", async () => {
    const pages = await Promise.all(
      [0, 2, 4].map((p_offset) => rpc<Page>("search_library", { p_limit: 2, p_offset, p_sort: "title", p_dir: "asc" })),
    );
    expect(pages.map((p) => p.total)).toEqual([4, 4, 4]);
    expect(pages.flatMap((p) => p.items.map((i) => i.display_title))).toEqual(["Арканум", "Дюна", "Ёлки", "Яма"]);
  });
  it("жанры для фильтра и статистика считаются по реальным данным", async () => {
    expect(await rpc("library_facets")).toMatchObject({ total: 4, year_min: 2001, year_max: 2021 });
    const collection = (n: string) => ({
      name: n,
      collection_type: "manual",
      sort_config: { by: "position", dir: "asc" },
    });
    const { data } = await db
      .from("collections")
      .insert([collection("a"), collection("b")])
      .select("id")
      .throwOnError();
    const [first] = (await rpc<Page>("search_library", { p_query: "дюна" })).items;
    for (const { id } of data!) await rpc("add_to_collection", { p_collection_id: id, p_work_id: first!.work_id });
    expect(await rpc("library_stats", { p_timezone: "Europe/Moscow" })).toMatchObject({
      total: 4,
      rated: 2,
      average_rating: 6.5,
      by_type: { movie: 2, game: 1, book: 1 },
      by_status: { planned: 2, completed: 1, dropped: 1 },
      by_rating: { "9": 1, "4": 1 },
      top_genres: [{ name: "Фантастика", count: 2 }, { count: 1 }, { count: 1 }, { count: 1 }],
    });
  });
  it("статистика пустой библиотеки пуста, а не выдумана", async () => {
    await rpc("delete_library_data");
    expect(await rpc("library_stats")).toEqual({
      total: 0,
      rated: 0,
      average_rating: null,
      by_type: {},
      by_status: {},
      by_rating: {},
      top_genres: [],
      by_month: {},
    });
  });
});

describe("коллекции", () => {
  const manual = async (name: string) =>
    (
      await db
        .from("collections")
        .insert({ name, collection_type: "manual", sort_config: { by: "position", dir: "asc" } })
        .select("id")
        .single()
        .throwOnError()
    ).data!.id as string;
  const smart = (rules: unknown) =>
    db
      .from("collections")
      .insert({ name: "умная", collection_type: "smart", rules, sort_config: { by: "added_at", dir: "desc" } })
      .select("id")
      .single();

  it("одно произведение в нескольких коллекциях, без повторов внутри", async () => {
    const [a, b, id] = [await manual("A"), await manual("B"), await save(dune)];
    for (const c of [a, b, a]) await rpc("add_to_collection", { p_collection_id: c, p_work_id: id });
    expect((await rpc<Page>("search_library", { p_collection: a })).total).toBe(1);
    expect((await getWork(id)).collections).toHaveLength(2);

    await db.from("collection_items").delete().match({ collection_id: a, work_id: id }).throwOnError();
    expect((await rpc<Page>("search_library", { p_collection: a })).total).toBe(0);
    expect((await rpc<Page>("search_library")).total).toBe(1);

    await db.from("collections").delete().eq("id", b).throwOnError();
    expect((await rpc<Page>("search_library")).total).toBe(1);
  });
  it("порядок задаётся вручную", async () => {
    const c = await manual("Порядок");
    const ids: string[] = [];
    for (const display_title of ["1", "2", "3"]) ids.push(await save({ display_title, collection_ids: [c] }));
    const order = () => titles({ p_collection: c, p_sort: "position", p_dir: "asc" });
    expect(await order()).toEqual(["1", "2", "3"]);
    await rpc("set_collection_order", { p_collection_id: c, p_work_ids: [ids[2], ids[0], ids[1]] });
    expect(await order()).toEqual(["3", "1", "2"]);
  });
  it("удаление произведения убирает его из коллекций", async () => {
    const c = await manual("A");
    const id = await save({ ...dune, collection_ids: [c] });
    await db.from("works").delete().eq("id", id).throwOnError();
    expect((await rpc<Page>("search_library", { p_collection: c })).total).toBe(0);
  });
  it("умная коллекция пересчитывается при изменении данных", async () => {
    const id = await save({ display_title: "Игра", media_type: "game", personal_rating: 8 });
    const { data } = await smart({
      match: "all",
      conditions: [
        { field: "media_type", op: "in", value: ["game"] },
        { field: "personal_rating", op: "gt", value: 8 },
      ],
    }).throwOnError();
    const total = async () => (await rpc<Page>("search_library", { p_collection: data!.id })).total;
    expect(await total()).toBe(0);
    await db.from("user_library").update({ personal_rating: 8.5 }).eq("work_id", id).throwOnError();
    expect(await total()).toBe(1);
    expect(await rpc<unknown[]>("list_collections")).toEqual([
      expect.objectContaining({ count: 1, previews: [expect.objectContaining({ work_id: id })] }),
    ]);
    expect(
      (await db.from("collection_items").insert({ collection_id: data!.id, work_id: id })).error?.message,
    ).toContain("smart_collection_is_computed");
  });
  it("операторы правил", async () => {
    await save({ ...dune, personal_rating: 9 });
    await save({ display_title: "Безоценочная", media_type: "book", genres: ["Поэзия"] });
    const check = async (conditions: unknown[], match = "all") =>
      (await titles({ p_rules: { match, conditions }, p_sort: "title", p_dir: "asc" })).join();
    expect(await check([{ field: "personal_rating", op: "is_empty" }])).toBe("Безоценочная");
    expect(await check([{ field: "personal_rating", op: "lt", value: 10 }])).toBe("Дюна");
    expect(await check([{ field: "genre", op: "in", value: ["фантастика", "Ужасы"] }])).toBe("Дюна");
    expect(await check([{ field: "genre", op: "not_in", value: ["Фантастика"] }])).toBe("Безоценочная");
    expect(
      await check([
        { field: "status", op: "not_in", value: ["completed"] },
        { field: "media_type", op: "in", value: ["book"] },
      ]),
    ).toBe("Безоценочная");
    expect(await check([{ field: "release_year", op: "gte", value: 2021 }])).toBe("Дюна");
    expect(await check([{ field: "title", op: "contains", value: "PART one" }])).toBe("Дюна");
    expect(await check([{ field: "added_at", op: "within_days", value: 30 }])).toBe("Безоценочная,Дюна");
    expect(await check([{ field: "added_at", op: "older_than_days", value: 30 }])).toBe("");
    expect(
      await check(
        [
          { field: "release_year", op: "lt", value: 1900 },
          { field: "genre", op: "in", value: ["Поэзия"] },
        ],
        "any",
      ),
    ).toBe("Безоценочная");
  });
  it.each([
    {},
    { match: "all", conditions: [] },
    { match: "xor", conditions: [{ field: "title", op: "contains", value: "a" }] },
    { match: "all", conditions: [{ field: "notes", op: "contains", value: "a" }] },
    { match: "all", conditions: [{ field: "personal_rating", op: "gt", value: "8; drop table works" }] },
    { match: "all", conditions: [{ field: "personal_rating", op: "gt", value: 11 }] },
    { match: "all", conditions: [{ field: "media_type", op: "in", value: [] }] },
    { match: "all", conditions: [{ field: "title", op: "contains", value: "!!!" }] },
    { match: "all", conditions: [null] },
  ])("отклоняет некорректные правила %j", async (rules) => {
    expect((await smart(rules)).error).not.toBeNull();
    await expect(rpc("search_library", { p_rules: rules })).rejects.toThrow("invalid_rules");
  });
});

it("экспорт содержит всё личное", async () => {
  const c = (
    await db
      .from("collections")
      .insert({ name: "К", collection_type: "manual", sort_config: { by: "position", dir: "asc" } })
      .select("id")
      .single()
      .throwOnError()
  ).data!.id;
  const id = await save({ ...dune, notes: "моё", personal_rating: 8, collection_ids: [c] });
  expect(await rpc("export_library")).toMatchObject({
    version: 1,
    works: [{ id, notes: "моё", personal_rating: 8, genres: ["Приключения", "Фантастика"] }],
    collections: [{ name: "К", items: [id] }],
  });
});
