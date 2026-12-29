import type { AdapterContext, Candidate, CatalogAdapter, Person } from "../types.ts";
import {
  assertId,
  DEFAULT_USER_AGENT,
  id,
  list,
  num,
  obj,
  ProviderError,
  requestJson,
  str,
  type Json,
} from "../http.ts";
import { httpsUrl, parseYear, markdownToPlainText, uniqueTitles } from "../text.ts";
import { normalizeGenres } from "../genres.ts";

function request(ctx: AdapterContext, path: string, body?: Json): Promise<unknown> {
  const base = ctx.env("MANGAUPDATES_BASE_URL") ?? "https://api.mangaupdates.com";
  return requestJson(`${base}/v1/${path}`, {
    fetch: ctx.fetch,
    method: body ? "POST" : "GET",
    headers: {
      "User-Agent": ctx.env("CATALOG_USER_AGENT") ?? DEFAULT_USER_AGENT,
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
}

const cover = (record: Json) => httpsUrl(obj(obj(record.image).url).original);
const pageUrl = (record: Json, seriesId: string) =>
  httpsUrl(record.url) ?? `https://www.mangaupdates.com/series.html?id=${seriesId}`;

export const mangaUpdates: CatalogAdapter = {
  id: "mangaupdates",
  name: "MangaUpdates",
  mediaTypes: ["manga"],
  requiredEnv: [],

  async search(query, ctx) {
    const data = await request(ctx, "series/search", { search: query.title, perpage: 20 });
    return list(obj(data).results).flatMap((item): Candidate[] => {
      const record = obj(item.record);
      const seriesId = id(record.series_id);
      const title = markdownToPlainText(record.title);
      const type = str(record.type);
      if (!seriesId || !title || type === "Novel") return [];
      return [
        {
          provider: "mangaupdates",
          external_id: seriesId,
          media_type: "manga",
          title,
          original_title: null,
          // hit_title — то из названий, по которому нашлась запись, часто русское.
          alt_titles: uniqueTitles([markdownToPlainText(item.hit_title)], [title]),
          year: parseYear(record.year),
          cover_url: cover(record),
          description: markdownToPlainText(record.description),
          creators: [],
          source_url: pageUrl(record, seriesId),
          note: type === "Manga" ? null : type,
        },
      ];
    });
  },

  async details(externalId, ctx) {
    assertId(externalId, /^\d{1,20}$/);
    const data = obj(await request(ctx, `series/${externalId}`));
    const title = markdownToPlainText(data.title);
    if (!title) throw new ProviderError("bad_response", "no title");
    const associated = uniqueTitles(
      list(data.associated).map((item) => markdownToPlainText(item.title)),
      [title],
    );
    const people: Person[] = [];
    for (const item of list(data.authors)) {
      const name = str(item.name);
      if (name)
        people.push({
          name,
          role: item.type === "Artist" ? "artist" : "author",
          external_person_id: id(item.author_id),
        });
    }
    for (const item of list(data.publishers)) {
      const name = str(item.publisher_name);
      if (name && item.type === "Original") people.push({ name, role: "publisher" });
    }
    const url = pageUrl(data, externalId);
    const score = num(data.bayesian_rating);
    const votes = num(data.rating_votes);
    return {
      media_type: "manga",
      display_title: title,
      original_title:
        associated.find((t) => /[\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Han}\p{Script=Hangul}]/u.test(t)) ??
        null,
      alt_titles: associated.slice(0, 30),
      description: markdownToPlainText(data.description),
      release_date: null,
      release_year: parseYear(data.year),
      cover_url: cover(data),
      genres: normalizeGenres(list(data.genres).map((g) => g.genre)),
      people,
      ratings:
        score !== null && votes
          ? [
              {
                provider: "mangaupdates",
                source_name: "Читатели MangaUpdates",
                kind: "audience",
                score,
                scale_max: 10,
                vote_count: votes,
                source_url: url,
              },
            ]
          : [],
      external: { provider: "mangaupdates", external_id: externalId, source_url: url },
      metadata: {},
    };
  },
};
