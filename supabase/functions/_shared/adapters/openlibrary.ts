import type { AdapterContext, Candidate, CatalogAdapter } from "../types.ts";
import {
  assertId,
  DEFAULT_USER_AGENT,
  list,
  num,
  obj,
  ProviderError,
  requestJson,
  str,
  strings,
  type Json,
} from "../http.ts";
import { normalizeTitle, parseYear, markdownToPlainText, uniqueTitles } from "../text.ts";
import { normalizeGenres } from "../genres.ts";

const FIELDS =
  "key,title,alternative_title,author_name,author_key,first_publish_year,cover_i,ratings_average,ratings_count";
/** Издание, лучше всего подошедшее к запросу, — обычно на языке запроса. */
const SEARCH_FIELDS = `${FIELDS},edition_count,editions,editions.title,editions.cover_i`;

function get(ctx: AdapterContext, path: string): Promise<unknown> {
  const base = ctx.env("OPENLIBRARY_BASE_URL") ?? "https://openlibrary.org";
  return requestJson(`${base}${path}`, {
    fetch: ctx.fetch,
    timeoutMs: 10_000, // отвечает неровно: обычно за секунду, иногда гораздо дольше
    headers: { "User-Agent": ctx.env("CATALOG_USER_AGENT") ?? DEFAULT_USER_AGENT },
  });
}

const cover = (value: unknown) => {
  const coverId = num(value);
  return coverId !== null && coverId > 0 ? `https://covers.openlibrary.org/b/id/${coverId}-L.jpg` : null;
};
const workId = (doc: Json) => /^\/works\/(OL\d+W)$/.exec(str(doc.key) ?? "")?.[1] ?? null;
const pageUrl = (olid: string) => `https://openlibrary.org/works/${olid}`;

export const openLibrary: CatalogAdapter = {
  id: "openlibrary",
  name: "Open Library",
  mediaTypes: ["book"],
  requiredEnv: [],

  async search(query, ctx) {
    const params = new URLSearchParams({ q: query.title, fields: SEARCH_FIELDS, limit: "20" });
    const found = list(obj(await get(ctx, `/search.json?${params}`)).docs);
    // Каноническое произведение собирает сотни изданий, случайные дубли — одно-два.
    const docs = found.toSorted((a, b) => (num(b.edition_count) ?? 0) - (num(a.edition_count) ?? 0));
    return docs.flatMap((doc): Candidate[] => {
      const olid = workId(doc);
      const workTitle = str(doc.title);
      if (!olid || !workTitle) return [];
      const edition = list(obj(doc.editions).docs)[0] ?? {};
      const editionTitle = str(edition.title);
      const localized = editionTitle !== null && normalizeTitle(editionTitle) === normalizeTitle(query.title);
      const title = localized ? editionTitle : workTitle;
      return [
        {
          provider: "openlibrary",
          external_id: olid,
          media_type: "book",
          title,
          original_title: null, // каталог его не различает
          alt_titles: uniqueTitles([workTitle, ...strings(doc.alternative_title)], [title]).slice(0, 20),
          year: parseYear(doc.first_publish_year),
          cover_url: cover(localized ? (edition.cover_i ?? doc.cover_i) : doc.cover_i),
          description: null,
          creators: strings(doc.author_name).slice(0, 5),
          source_url: pageUrl(olid),
          note: null,
        },
      ];
    });
  },

  async details(externalId, ctx) {
    assertId(externalId, /^OL\d{1,12}W$/);
    // В карточке работы нет имён авторов и оценок, они есть в поисковом индексе.
    const params = new URLSearchParams({ q: `key:/works/${externalId}`, fields: FIELDS, limit: "1" });
    const [workData, searchData] = await Promise.all([
      get(ctx, `/works/${externalId}.json`),
      get(ctx, `/search.json?${params}`),
    ]);
    const work = obj(workData);
    const doc = list(obj(searchData).docs)[0] ?? {};
    const title = str(work.title) ?? str(doc.title);
    if (!title) throw new ProviderError("bad_response", "no title");

    const description = str(work.description) ?? str(obj(work.description).value);
    const authorKeys = strings(doc.author_key);
    const url = pageUrl(externalId);
    const score = num(doc.ratings_average);
    const votes = num(doc.ratings_count);
    return {
      media_type: "book",
      display_title: title,
      original_title: null,
      alt_titles: uniqueTitles(strings(doc.alternative_title), [title]).slice(0, 15),
      // После черты в Open Library идут «См. также» и списки изданий.
      description: markdownToPlainText(description?.split(/\r?\n-{3,}\s*\r?\n/)[0]),
      release_date: null,
      release_year: parseYear(doc.first_publish_year),
      cover_url: cover(doc.cover_i) ?? cover(Array.isArray(work.covers) ? work.covers[0] : null),
      // Темы Open Library — свободные метки читателей; берём только распознанные жанры.
      genres: normalizeGenres(strings(work.subjects), { onlyKnown: true }).slice(0, 8),
      people: strings(doc.author_name)
        .slice(0, 10)
        .map((name, i) => ({
          name,
          role: "author",
          external_person_id: authorKeys[i] ?? null,
        })),
      ratings:
        score !== null && votes
          ? [
              {
                provider: "openlibrary",
                source_name: "Читатели Open Library",
                kind: "audience",
                score: Math.round(score * 100) / 100,
                scale_max: 5,
                vote_count: votes,
                source_url: url,
              },
            ]
          : [],
      external: { provider: "openlibrary", external_id: externalId, source_url: url },
      metadata: {},
    };
  },
};
