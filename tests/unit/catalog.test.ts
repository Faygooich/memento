import { beforeEach, describe, expect, it, vi } from "vitest";
import { handleCatalogRequest, type CatalogDeps } from "@shared/catalog.ts";
import { resetIgdbToken } from "@shared/adapters/igdb.ts";
import { classifyTmdb } from "@shared/adapters/tmdb.ts";
import type { WorkMetadata } from "@shared/types.ts";
import * as data from "../mock/data.ts";

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const ENV: Record<string, string> = {
  TMDB_API_TOKEN: "secret-tmdb",
  IGDB_CLIENT_ID: "cid",
  IGDB_CLIENT_SECRET: "secret-igdb",
};

type Handler = (url: URL, init: RequestInit) => Response | Promise<Response>;
function upstream(url: URL, init: RequestInit): Response {
  const path = url.pathname;
  if (url.host === "api.themoviedb.org") {
    if (path === "/3/search/movie") return json({ results: data.MOVIES.slice(0, 2) });
    if (path === "/3/search/tv") return json({ results: [] });
    const [, kind, id] = /^\/3\/(movie|tv)\/(\d+)$/.exec(path)!;
    return json((kind === "movie" ? data.MOVIE_DETAILS : data.TV_DETAILS)[id!] ?? {}, 200);
  }
  if (url.host === "id.twitch.tv") return json({ access_token: "tok", expires_in: 1000 });
  if (url.host === "api.igdb.com") return json(String(init.body).includes("where id") ? [data.GAMES[0]] : data.GAMES);
  if (url.host === "openlibrary.org") {
    if (path === "/search.json") {
      const q = url.searchParams.get("q")!;
      const wanted = q.startsWith("Пикник") ? ["OL34942623W", "OL7967812W"] : [q.startsWith("key:") ? q : "OL893415W"];
      return json({ docs: data.BOOKS.filter((b) => wanted.some((w) => w.endsWith(b.key.slice(7)))) });
    }
    return json(data.BOOK_DETAILS[path.slice(7, -5)]);
  }
  if (url.host === "api.mangaupdates.com")
    return json(path.endsWith("search") ? { results: data.MANGA } : data.MANGA_DETAILS["88"]);
  if (url.host === "musicbrainz.org") return json(data.SOUNDTRACKS);
  throw new TypeError("network");
}

function setup(
  options: { env?: Record<string, string>; handler?: Handler; userId?: string | null; quota?: boolean } = {},
) {
  const store = new Map<string, unknown>();
  const env = options.env ?? ENV;
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) =>
    (options.handler ?? upstream)(new URL(String(input)), init ?? {}),
  );
  const log = vi.fn();
  const deps: CatalogDeps = {
    env: (key) => env[key],
    fetch: fetchMock as unknown as typeof fetch,
    authenticate: async () => (options.userId === undefined ? "user-1" : options.userId),
    consumeQuota: async () => options.quota ?? true,
    cache: { get: async (key) => store.get(key) ?? null, set: async (key, _p, value) => void store.set(key, value) },
    log,
  };
  const call = async (body: unknown) => {
    const response = await handleCatalogRequest(
      new Request("http://f/catalog", { method: "POST", body: JSON.stringify(body) }),
      deps,
    );
    return { status: response.status, body: await response.json() };
  };
  return { call, fetchMock, log, deps };
}
const details = async (provider: string, external_id: string) => {
  const { body } = await setup().call({ action: "details", provider, external_id });
  return body.work as WorkMetadata;
};

beforeEach(resetIgdbToken);

describe("адаптеры: нормализация", () => {
  it("TMDB: фильм", async () => {
    const work = await details("tmdb", "movie/438631");
    expect(work).toMatchObject({
      media_type: "movie",
      display_title: "Дюна",
      original_title: "Dune",
      release_date: "2021-09-15",
      release_year: 2021,
      genres: ["Фантастика", "Приключения"],
      cover_url: "https://image.tmdb.org/t/p/w500/dune2021.jpg",
      metadata: { runtime_minutes: 155 },
    });
    expect(work.alt_titles).toEqual(["Dune: Part One"]);
    expect(work.people.map((p) => p.role)).toEqual(["director", "writer", "composer", "actor", "actor"]);
    expect(work.people[3]).toMatchObject({ name: "Тимоти Шаламе", character_name: "Paul Atreides" });
    expect(work.ratings).toEqual([expect.objectContaining({ kind: "audience", score: 7.8, scale_max: 10 })]);
  });
  it("TMDB: аниме определяется по языку оригинала, озвучка — отдельная роль", async () => {
    const work = await details("tmdb", "movie/129");
    expect(work.media_type).toBe("anime");
    expect(work.people).toContainEqual(
      expect.objectContaining({ role: "voice_actor", character_name: "Chihiro Ogino" }),
    );
    expect(work.people).toContainEqual(expect.objectContaining({ role: "studio", name: "Studio Ghibli" }));
    expect(classifyTmdb("tv", [16], "en")).toBe("animated_series");
    expect(classifyTmdb("movie", [16], "fr")).toBe("cartoon");
    expect(classifyTmdb("tv", [18], "ja")).toBe("series");
  });
  it("TMDB: пустое русское описание берётся с английского, нулевые голоса не превращаются в оценку", async () => {
    const work = await details("tmdb", "movie/335984");
    expect(work.description).toBe("A young blade runner uncovers a secret.");
    expect(work.ratings).toEqual([]);
    expect(work.cover_url).toBeNull();
    expect(work.people).toEqual([]);
  });
  it("IGDB: критики и игроки хранятся раздельно", async () => {
    const work = await details("igdb", "1942");
    expect(work.ratings).toEqual([
      expect.objectContaining({ kind: "critics", score: 91.7, scale_max: 100, vote_count: 18 }),
      expect.objectContaining({ kind: "audience", score: 93.4, vote_count: 5000 }),
    ]);
    expect(work.release_date).toBe("2015-05-19");
    expect(work.genres).toEqual(["Ролевая игра", "Приключения"]);
    expect(work.people).toHaveLength(3);
  });
  it("Open Library: свободные метки не попадают в жанры, HTML вычищается", async () => {
    expect(await details("openlibrary", "OL893415W")).toMatchObject({
      genres: ["Фантастика"],
      release_date: null,
      release_year: 1965,
    });
    expect(await details("openlibrary", "OL1168083W")).toMatchObject({
      description: "Winston Smith.",
      ratings: [],
      cover_url: null,
      alt_titles: ["1984"],
    });
  });
  it("Open Library: русское название издания и каноническое произведение впереди дублей", async () => {
    const { body } = await setup().call({ action: "search", query: "Пикник на обочине", media_type: "book" });
    expect(body.candidates[0]).toMatchObject({
      external_id: "OL7967812W",
      title: "Пикник на обочине",
      original_title: null,
      alt_titles: ["Roadside Picnic"],
      year: 1972,
      is_best: true,
    });
  });
  it("MangaUpdates: оригинальное название, авторы, жанры", async () => {
    expect(await details("mangaupdates", "88")).toMatchObject({
      original_title: "ベルセルク",
      description: "Guts, the Black Swordsman.",
      genres: ["Боевик", "Сэйнэн", "Ужасы"],
      people: [{ role: "author" }, { role: "artist" }, { role: "publisher", name: "Hakusensha" }],
    });
  });
});

describe("поиск", () => {
  it("собирает варианты всех источников и отсеивает романы из манги", async () => {
    const { body } = await setup().call({ action: "search", query: "Берсерк", media_type: "manga" });
    expect(body.candidates).toHaveLength(1);
    expect(body.candidates[0]).toMatchObject({ title: "Берсерк", alt_titles: ["Berserk"], is_best: true });
    expect(body.sources).toEqual([{ provider: "mangaupdates", name: "MangaUpdates", status: "ok" }]);
  });
  it("сбой одного источника не ломает остальные", async () => {
    const { call, log } = setup({
      handler: (url, init) => (url.host === "api.themoviedb.org" ? json({}, 500) : upstream(url, init)),
    });
    const { status, body } = await call({ action: "search", query: "Dune" });
    expect(status).toBe(200);
    expect(body.sources).toContainEqual({ provider: "tmdb", name: "TMDB", status: "unavailable" });
    expect(body.candidates.some((c: { provider: string }) => c.provider === "openlibrary")).toBe(true);
    // В журнале нет ни запроса пользователя, ни ключей.
    expect(JSON.stringify(log.mock.calls)).not.toMatch(/dune|secret/i);
  });
  it("источник без ключа не вызывается и честно помечается", async () => {
    const { call, fetchMock } = setup({ env: {} });
    const { body } = await call({ action: "search", query: "Dune", media_type: "movie" });
    expect(body).toEqual({ candidates: [], sources: [{ provider: "tmdb", name: "TMDB", status: "not_configured" }] });
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it("429 не повторяется, 5xx повторяется один раз", async () => {
    const limited = setup({ handler: () => json({}, 429) });
    expect((await limited.call({ action: "search", query: "x", media_type: "book" })).body.sources[0].status).toBe(
      "rate_limited",
    );
    expect(limited.fetchMock).toHaveBeenCalledTimes(1);
    const broken = setup({ handler: () => json({}, 503) });
    await broken.call({ action: "search", query: "x", media_type: "book" });
    expect(broken.fetchMock).toHaveBeenCalledTimes(2);
  });
  it("повторный запрос берётся из кэша, ошибки не кэшируются", async () => {
    let fail = true;
    const { call, fetchMock } = setup({ handler: (url, init) => (fail ? json({}, 429) : upstream(url, init)) });
    const request = { action: "search", query: "Dune", media_type: "book" };
    await call(request);
    fail = false;
    expect((await call(request)).body.candidates).toHaveLength(1);
    await call({ ...request, query: "  DUNE " });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
  it("не-JSON от источника — ошибка источника, а не приложения", async () => {
    const { call } = setup({ handler: () => new Response("<html>") });
    expect((await call({ action: "search", query: "x", media_type: "book" })).body.sources[0].status).toBe(
      "bad_response",
    );
  });
  it("IGDB: отозванный токен обновляется один раз", async () => {
    let tokens = 0;
    const { call } = setup({
      handler: (url, init) => {
        if (url.host === "id.twitch.tv") return json({ access_token: `t${++tokens}`, expires_in: 5000 });
        const auth = (init.headers as Record<string, string>).Authorization;
        return auth === "Bearer t1" ? json({}, 401) : json(data.GAMES);
      },
    });
    const { body } = await call({ action: "search", query: "Witcher", media_type: "game" });
    expect(body.sources[0].status).toBe("ok");
    expect(tokens).toBe(2);
  });
});

describe("граница запроса", () => {
  it("требует входа и соблюдает лимит", async () => {
    expect((await setup({ userId: null }).call({ action: "providers" })).status).toBe(401);
    expect((await setup({ quota: false }).call({ action: "search", query: "x" })).status).toBe(429);
  });
  it("отклоняет мусор", async () => {
    const { call, fetchMock } = setup();
    for (const body of [
      null,
      [],
      {},
      { action: "drop" },
      { action: "search" },
      { action: "search", query: "x".repeat(201) },
      { action: "search", query: "x", media_type: "podcast" },
      { action: "details", provider: "evil", external_id: "1" },
    ]) {
      expect((await call(body)).status).toBe(400);
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it("внешний идентификатор не может увести запрос на другой путь", async () => {
    const { call, fetchMock } = setup();
    for (const external_id of ["movie/1/../../account", "movie/1?x=1", "person/1"]) {
      expect((await call({ action: "details", provider: "tmdb", external_id })).status).toBe(404);
    }
    expect((await call({ action: "details", provider: "igdb", external_id: "1; fields *" })).status).toBe(404);
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it("providers сообщает о настройке, но не раскрывает ключи", async () => {
    const { body } = await setup().call({ action: "providers" });
    expect(body.test_mode).toBe(false);
    expect(body.providers.find((p: { id: string }) => p.id === "googlebooks").configured).toBe(false);
    expect(JSON.stringify(body)).not.toContain("secret");
  });
});
