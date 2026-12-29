import type {
  AdapterContext,
  Candidate,
  CatalogAdapter,
  MediaType,
  Person,
  SearchQuery,
  WorkMetadata,
} from "../types.ts";
import { assertId, id, list, num, obj, ProviderError, requestJson, requireEnv, str, type Json } from "../http.ts";
import { parseDate, parseYear, toPlainText, uniqueTitles } from "../text.ts";
import { normalizeGenres } from "../genres.ts";

type Kind = "movie" | "tv";
const ANIMATION = 16;

const KINDS: Record<MediaType, Kind[]> = {
  movie: ["movie"],
  cartoon: ["movie"],
  series: ["tv"],
  animated_series: ["tv"],
  anime: ["tv", "movie"],
  game: [],
  book: [],
  manga: [],
};

/** TMDB не знает категории «аниме»: определяем по жанру «анимация» и японскому происхождению. */
export function classifyTmdb(kind: Kind, genreIds: number[], originalLanguage: string | null): MediaType {
  if (!genreIds.includes(ANIMATION)) return kind === "movie" ? "movie" : "series";
  if (originalLanguage === "ja") return "anime";
  return kind === "movie" ? "cartoon" : "animated_series";
}

function get(ctx: AdapterContext, path: string, params: Record<string, string>): Promise<unknown> {
  const token = requireEnv(ctx.env, "TMDB_API_TOKEN");
  const base = ctx.env("TMDB_BASE_URL") ?? "https://api.themoviedb.org";
  const query = new URLSearchParams({ language: "ru-RU", ...params });
  return requestJson(`${base}/3/${path}?${query}`, { fetch: ctx.fetch, headers: { Authorization: `Bearer ${token}` } });
}

const cover = (path: unknown) => (str(path) ? `https://image.tmdb.org/t/p/w500${str(path)}` : null);
const pageUrl = (kind: Kind, tmdbId: string) => `https://www.themoviedb.org/${kind}/${tmdbId}`;

function toCandidate(kind: Kind, item: Json): Candidate | null {
  const tmdbId = id(item.id);
  const original = str(item.original_title) ?? str(item.original_name);
  const title = str(item.title) ?? str(item.name) ?? original;
  if (!tmdbId || !title) return null;
  const genreIds = Array.isArray(item.genre_ids)
    ? item.genre_ids.filter((g): g is number => typeof g === "number")
    : [];
  return {
    provider: "tmdb",
    external_id: `${kind}/${tmdbId}`,
    media_type: classifyTmdb(kind, genreIds, str(item.original_language)),
    title,
    original_title: original,
    alt_titles: [],
    year: parseYear(item.release_date ?? item.first_air_date),
    cover_url: cover(item.poster_path),
    description: toPlainText(item.overview),
    creators: [],
    source_url: pageUrl(kind, tmdbId),
    note: null,
  };
}

async function searchKind(kind: Kind, query: SearchQuery, ctx: AdapterContext): Promise<Candidate[]> {
  // Распознанный год может быть частью названия («Чудо-женщина: 1984»), поэтому ищем и с ним, и без.
  const requests = [get(ctx, `search/${kind}`, { query: query.text, include_adult: "false" })];
  if (query.year !== null) {
    const yearParam = kind === "movie" ? "year" : "first_air_date_year";
    requests.unshift(
      get(ctx, `search/${kind}`, { query: query.title, include_adult: "false", [yearParam]: String(query.year) }),
    );
  }
  const seen = new Set<string>();
  return (await Promise.all(requests))
    .flatMap((data) => list(obj(data).results))
    .map((item) => toCandidate(kind, item))
    .filter((item): item is Candidate => item !== null && !seen.has(item.external_id) && !!seen.add(item.external_id));
}

function people(kind: Kind, data: Json, animated: boolean): Person[] {
  const credits = obj(kind === "movie" ? data.credits : data.aggregate_credits);
  const result: Person[] = [];
  const add = (item: Json, role: Person["role"], character: string | null = null) => {
    const name = str(item.name);
    if (!name || result.some((p) => p.name === name && p.role === role)) return;
    result.push({ name, role, character_name: character, external_person_id: id(item.id) });
  };
  for (const item of list(data.created_by)) add(item, "creator");
  const jobs = (item: Json) => [str(item.job), ...list(item.jobs).map((job) => str(job.job))];
  const crew = list(credits.crew);
  const byJob = (names: string[], role: Person["role"], max: number) =>
    crew
      .filter((item) => jobs(item).some((job) => job && names.includes(job)))
      .slice(0, max)
      .forEach((item) => add(item, role));
  // У сериала режиссёров десятки, по одному на серию: показываем только создателей.
  if (kind === "movie") byJob(["Director"], "director", 5);
  byJob(["Screenplay", "Writer"], "writer", 5);
  byJob(["Original Music Composer"], "composer", 3);
  if (animated)
    list(data.production_companies)
      .slice(0, 2)
      .forEach((item) => add({ name: item.name, id: null }, "studio"));
  for (const item of list(credits.cast).slice(0, 20)) {
    const character = str(item.character) ?? str(list(item.roles)[0]?.character);
    add(item, animated ? "voice_actor" : "actor", character?.replace(/\s*\(voice\)$/i, "").slice(0, 300) || null);
  }
  return result;
}

function overview(data: Json): string | null {
  const localized = toPlainText(data.overview);
  if (localized) return localized;
  const english = list(obj(data.translations).translations).find((item) => item.iso_639_1 === "en");
  return toPlainText(obj(english?.data).overview);
}

export const tmdb: CatalogAdapter = {
  id: "tmdb",
  name: "TMDB",
  mediaTypes: ["movie", "series", "anime", "cartoon", "animated_series"],
  requiredEnv: ["TMDB_API_TOKEN"],

  async search(query, ctx) {
    const kinds: Kind[] = query.media_type ? KINDS[query.media_type] : ["movie", "tv"];
    const lists = await Promise.all(kinds.map((kind) => searchKind(kind, query, ctx)));
    // Чередуем фильмы и сериалы, чтобы позиция в выдаче была сопоставима.
    const longest = Math.max(0, ...lists.map((items) => items.length));
    return Array.from({ length: longest }, (_, i) => lists.flatMap((items) => items[i] ?? []))
      .flat()
      .slice(0, 24);
  },

  async details(externalId, ctx) {
    assertId(externalId, /^(movie|tv)\/\d{1,12}$/);
    const [kind, tmdbId] = externalId.split("/") as [Kind, string];
    const credits = kind === "movie" ? "credits" : "aggregate_credits";
    const data = obj(await get(ctx, externalId, { append_to_response: `${credits},alternative_titles,translations` }));
    const original = str(data.original_title) ?? str(data.original_name);
    const title = str(data.title) ?? str(data.name) ?? original;
    if (!title) throw new ProviderError("bad_response", "no title");

    const genres = list(data.genres);
    const mediaType = classifyTmdb(
      kind,
      genres.map((g) => num(g.id) ?? 0),
      str(data.original_language),
    );
    const animated = mediaType !== "movie" && mediaType !== "series";
    const alternative = obj(data.alternative_titles);
    const altItems = [...list(alternative.titles), ...list(alternative.results)];
    const preferred = altItems.filter((item) => ["RU", "US", "GB", "JP"].includes(String(item.iso_3166_1)));
    const english = list(obj(data.translations).translations).find((item) => item.iso_639_1 === "en");
    const date = data.release_date ?? data.first_air_date;
    const score = num(data.vote_average);
    const votes = num(data.vote_count);
    const sourceUrl = pageUrl(kind, tmdbId);

    const metadata: WorkMetadata["metadata"] = {};
    const runtime = num(data.runtime);
    const seasons = num(data.number_of_seasons);
    const episodes = num(data.number_of_episodes);
    if (runtime) metadata.runtime_minutes = runtime;
    if (seasons) metadata.seasons = seasons;
    if (episodes) metadata.episodes = episodes;

    return {
      media_type: mediaType,
      display_title: title,
      original_title: original,
      alt_titles: uniqueTitles(
        [obj(english?.data).title, obj(english?.data).name, ...preferred.map((item) => item.title)],
        [title, original],
      ).slice(0, 15),
      description: overview(data),
      release_date: parseDate(date),
      release_year: parseYear(date),
      cover_url: cover(data.poster_path),
      genres: normalizeGenres(genres.map((g) => g.name)),
      people: people(kind, data, animated),
      ratings:
        score !== null && votes
          ? [
              {
                provider: "tmdb",
                source_name: "TMDB",
                kind: "audience",
                score,
                scale_max: 10,
                vote_count: votes,
                source_url: sourceUrl,
              },
            ]
          : [],
      external: { provider: "tmdb", external_id: externalId, source_url: sourceUrl },
      metadata,
    };
  },
};
