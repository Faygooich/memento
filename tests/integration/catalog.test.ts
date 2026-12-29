// Edge Function в настоящем рантайме Supabase; вместо внешних каталогов — tests/mock/server.ts.
import { afterAll, beforeAll, expect, it } from "vitest";
import { adminClient, anonClient, createUser, localStack, mockOutage, removeUser, type TestUser } from "../helpers.ts";

const stack = localStack();
let user: TestUser;
const invoke = async (body: Record<string, unknown>) => {
  const { data, error } = await user.client.functions.invoke("catalog", { body });
  if (error) throw error;
  return data;
};

beforeAll(async () => {
  user = await createUser(stack, "catalog");
  await adminClient(stack).from("provider_cache").delete().neq("cache_key", "");
  await mockOutage([]);
});
afterAll(async () => {
  await mockOutage([]);
  await removeUser(stack, user);
});

it("поиск → детали → сохранение → повтор без дубликата", async () => {
  const { candidates } = await invoke({ action: "search", query: "Дюна 2021", media_type: "movie" });
  expect(candidates[0]).toMatchObject({ external_id: "movie/438631", is_best: true });
  const { work } = await invoke({ action: "details", provider: "tmdb", external_id: candidates[0].external_id });
  const first = await user.client.rpc("save_work", { p: work }).throwOnError();
  const second = await user.client.rpc("save_work", { p: work }).throwOnError();
  expect([first.data.created, second.data.created]).toEqual([true, false]);
  expect(second.data.work_id).toBe(first.data.work_id);
});

it.each([
  ["igdb", "1942"],
  ["openlibrary", "OL893415W"],
  ["mangaupdates", "88"],
  ["tmdb", "tv/1396"],
  ["tmdb", "movie/129"],
])("нормализованные данные %s %s проходят ограничения базы", async (provider, external_id) => {
  const { work } = await invoke({ action: "details", provider, external_id });
  const { data } = await user.client.rpc("save_work", { p: work }).throwOnError();
  const saved = (await user.client.rpc("get_work", { p_work_id: data.work_id }).throwOnError()).data;
  expect(saved).toMatchObject({ display_title: work.display_title, external_ids: [{ provider, external_id }] });
  expect(saved.people).toHaveLength(work.people.length);
});

it("кэш в базе спасает при недоступности источника; новый запрос честно сообщает о сбое", async () => {
  const request = { action: "search", query: "Berserk", media_type: "manga" };
  expect((await invoke(request)).candidates).toHaveLength(1);
  await mockOutage(["mangaupdates"]);
  expect((await invoke(request)).candidates).toHaveLength(1);
  const fresh = await invoke({ ...request, query: "Берсерк" });
  expect(fresh).toEqual({
    candidates: [],
    sources: [{ provider: "mangaupdates", name: "MangaUpdates", status: "unavailable" }],
  });
  await mockOutage([]);
  expect((await invoke({ ...request, query: "Берсерк" })).candidates).toHaveLength(1);
});

it("саундтреки и признак тестового режима", async () => {
  expect((await invoke({ action: "soundtracks", title: "Dune" })).candidates[0]).toMatchObject({
    artist: "Hans Zimmer",
    year: 2021,
  });
  expect((await invoke({ action: "providers" })).test_mode).toBe(true);
});

it("без пользовательской сессии функция недоступна", async () => {
  const { error } = await anonClient(stack).functions.invoke("catalog", { body: { action: "providers" } });
  expect(error?.context.status).toBe(401);
});
