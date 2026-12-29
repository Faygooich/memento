import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { adminClient, anonClient, createUser, localStack, removeUser, type TestUser } from "../helpers.ts";

const stack = localStack();
let alice: TestUser;
let bob: TestUser;
let workId: string;
let collectionId: string;
let genreId: string;

const manual = (name: string) => ({ name, collection_type: "manual", sort_config: { by: "position", dir: "asc" } });
const OWNED = [
  "works",
  "work_titles",
  "work_external_ids",
  "genres",
  "work_genres",
  "work_people",
  "work_ratings",
  "soundtrack_links",
  "user_library",
  "collections",
  "collection_items",
  "library_entries",
];

beforeAll(async () => {
  [alice, bob] = await Promise.all([createUser(stack, "alice"), createUser(stack, "bob")]);
  const { data: collection } = await alice.client
    .from("collections")
    .insert(manual("Секретное"))
    .select("id")
    .single()
    .throwOnError();
  collectionId = collection!.id;
  const { data } = await alice.client
    .rpc("save_work", {
      p: {
        media_type: "movie",
        display_title: "Тайна",
        notes: "личная заметка",
        genres: ["Драма"],
        alt_titles: ["Secret"],
        collection_ids: [collectionId],
        people: [{ name: "A", role: "actor" }],
        external: { provider: "tmdb", external_id: "movie/1" },
        ratings: [{ provider: "tmdb", source_name: "TMDB", kind: "audience", score: 5, scale_max: 10, vote_count: 1 }],
      },
    })
    .throwOnError();
  workId = data.work_id;
  await alice.client
    .from("soundtrack_links")
    .insert({ work_id: workId, title: "OST", url: "https://example.com/ost" })
    .throwOnError();
  genreId = (await alice.client.from("genres").select("id").single().throwOnError()).data!.id;
});
afterAll(() => Promise.all([removeUser(stack, alice), removeUser(stack, bob)]));

describe("изоляция пользователей", () => {
  it.each(OWNED)("чужие строки %s не видны, свои — видны", async (table) => {
    expect((await bob.client.from(table).select("*")).data).toEqual([]);
    expect((await alice.client.from(table).select("*")).data!.length).toBeGreaterThan(0);
  });
  it("функции чтения не отдают чужого", async () => {
    expect((await bob.client.rpc("get_work", { p_work_id: workId })).data).toBeNull();
    expect((await bob.client.rpc("search_library")).data.total).toBe(0);
    expect((await bob.client.rpc("search_library", { p_collection: collectionId })).error?.message).toBe(
      "collection_not_found",
    );
    expect((await bob.client.rpc("list_collections")).data).toEqual([]);
    expect(JSON.stringify((await bob.client.rpc("export_library")).data)).not.toContain("личная заметка");
    expect((await bob.client.from("profiles").select("id")).data).toEqual([{ id: bob.id }]);
  });
  it("чужое нельзя изменить или удалить", async () => {
    await bob.client.from("user_library").update({ notes: "взлом" }).eq("work_id", workId);
    await bob.client.from("works").delete().eq("id", workId);
    await bob.client.from("collections").delete().eq("id", collectionId);
    expect(
      (await bob.client.rpc("update_work", { p_work_id: workId, p_patch: { display_title: "взлом" } })).error?.message,
    ).toBe("work_not_found");
    expect((await bob.client.rpc("apply_metadata", { p_work_id: workId, p: {}, p_relink: true })).error?.message).toBe(
      "work_not_found",
    );
    await bob.client.rpc("set_collection_order", { p_collection_id: collectionId, p_work_ids: [workId] });
    await bob.client.rpc("delete_library_data").throwOnError();
    const { data } = await alice.client.rpc("get_work", { p_work_id: workId });
    expect(data).toMatchObject({
      display_title: "Тайна",
      notes: "личная заметка",
      collections: [{ id: collectionId }],
    });
  });
  it("нельзя записать от чужого имени", async () => {
    for (const [table, row] of [
      ["works", { owner_id: alice.id, media_type: "movie", display_title: "x" }],
      ["collections", { ...manual("x"), user_id: alice.id }],
      ["user_library", { user_id: alice.id, work_id: workId }],
      ["soundtrack_links", { owner_id: alice.id, work_id: workId, title: "x", url: "https://x.example" }],
    ] as const) {
      expect((await bob.client.from(table).insert(row)).error?.code, table).toBe("42501");
    }
  });
  it("нельзя связать своё с чужим", async () => {
    const { data: own } = await bob.client
      .rpc("save_work", { p: { media_type: "movie", display_title: "Моё" } })
      .throwOnError();
    const { data: ownCollection } = await bob.client
      .from("collections")
      .insert(manual("Моя"))
      .select("id")
      .single()
      .throwOnError();
    expect(
      (await bob.client.rpc("add_to_collection", { p_collection_id: collectionId, p_work_id: own.work_id })).error
        ?.code,
    ).toBe("23503");
    expect(
      (await bob.client.rpc("add_to_collection", { p_collection_id: ownCollection!.id, p_work_id: workId })).error
        ?.code,
    ).toBe("23503");
    expect((await bob.client.from("work_genres").insert({ work_id: own.work_id, genre_id: genreId })).error?.code).toBe(
      "23503",
    );
    expect(
      (await bob.client.from("work_people").insert({ work_id: workId, name: "x", role: "actor" })).error?.code,
    ).toBe("23503");
    expect((await bob.client.from("works").update({ owner_id: alice.id }).eq("id", own.work_id)).error).not.toBeNull();
  });
  it("один и тот же внешний идентификатор у разных пользователей — разные записи", async () => {
    const { data } = await bob.client
      .rpc("save_work", {
        p: { media_type: "movie", display_title: "Т", external: { provider: "tmdb", external_id: "movie/1" } },
      })
      .throwOnError();
    expect(data.created).toBe(true);
    expect(data.work_id).not.toBe(workId);
  });
  it("с чужим id сохранить нельзя и содержимое не раскрывается", async () => {
    const { data, error } = await bob.client.rpc("save_work", {
      p: { id: workId, media_type: "movie", display_title: "x" },
    });
    expect(data).toBeNull();
    expect(error?.code).toBe("23505");
  });
});

describe("границы доступа", () => {
  it("без входа недоступно ничего", async () => {
    const anon = anonClient(stack);
    for (const table of [...OWNED, "profiles", "media_types", "provider_cache", "api_usage"]) {
      expect((await anon.from(table).select("*")).error?.code, table).toBe("42501");
    }
    for (const fn of [
      "search_library",
      "library_stats",
      "export_library",
      "delete_own_account",
      "delete_library_data",
    ]) {
      expect((await anon.rpc(fn)).error?.code, fn).toBe("42501");
    }
  });
  it("служебные таблицы и функции закрыты от пользователей", async () => {
    expect((await bob.client.from("provider_cache").select("*")).error?.code).toBe("42501");
    expect((await bob.client.from("api_usage").select("*")).error?.code).toBe("42501");
    expect((await bob.client.rpc("consume_api_quota", { p_user_id: alice.id, p_limit: 1 })).error?.code).toBe("42501");
    expect(
      (await bob.client.from("media_types").insert({ code: "podcast", label: "x", position: 9 })).error?.code,
    ).toBe("42501");
    expect((await bob.client.from("profiles").update({ id: alice.id }).eq("id", bob.id)).error?.code).toBe("42501");
  });
  it("счётчик запросов ограничивает частоту", async () => {
    const consume = async () =>
      (await adminClient(stack).rpc("consume_api_quota", { p_user_id: bob.id, p_limit: 2 }).throwOnError()).data;
    // Граница минуты может обнулить окно, поэтому проверяем последовательность целиком.
    const results = [await consume(), await consume(), await consume(), await consume(), await consume()];
    expect(results[0]).toBe(true);
    expect(results).toContain(false);
  });
  it("удаление аккаунта стирает только свои данные", async () => {
    const carol = await createUser(stack, "carol");
    await carol.client.rpc("save_work", { p: { media_type: "book", display_title: "Временное" } }).throwOnError();
    await carol.client.rpc("delete_own_account").throwOnError();
    const admin = adminClient(stack);
    expect((await admin.auth.admin.getUserById(carol.id)).data.user).toBeNull();
    expect((await admin.from("works").select("id").eq("owner_id", carol.id)).data).toEqual([]);
    expect((await admin.from("works").select("id").eq("owner_id", alice.id)).data).toHaveLength(1);
  });
});
