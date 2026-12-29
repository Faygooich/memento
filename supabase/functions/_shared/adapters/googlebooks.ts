import type { AdapterContext, Candidate, CatalogAdapter, WorkMetadata } from "../types.ts";
import {
  assertId,
  id,
  list,
  num,
  obj,
  ProviderError,
  requestJson,
  requireEnv,
  str,
  strings,
  type Json,
} from "../http.ts";
import { httpsUrl, parseDate, parseYear, toPlainText } from "../text.ts";
import { normalizeGenres } from "../genres.ts";

// Записи Google Books — отдельные издания, а не произведения. Поэтому источник
// дополнительный: нужен прежде всего для русских книг, которых нет в Open Library.

function get(ctx: AdapterContext, path: string, params: Record<string, string> = {}): Promise<unknown> {
  const key = requireEnv(ctx.env, "GOOGLE_BOOKS_API_KEY");
  const base = ctx.env("GOOGLE_BOOKS_BASE_URL") ?? "https://www.googleapis.com";
  return requestJson(`${base}/books/v1/${path}?${new URLSearchParams({ ...params, key })}`, { fetch: ctx.fetch });
}

const fullTitle = (info: Json) => {
  const title = str(info.title);
  const subtitle = str(info.subtitle);
  return title && subtitle ? `${title}. ${subtitle}` : title;
};
const cover = (info: Json) => {
  const images = obj(info.imageLinks);
  return httpsUrl(images.thumbnail ?? images.smallThumbnail)?.replace("&edge=curl", "") ?? null;
};
const pageUrl = (volumeId: string) => `https://books.google.com/books?id=${volumeId}`;

export const googleBooks: CatalogAdapter = {
  id: "googlebooks",
  name: "Google Books",
  mediaTypes: ["book"],
  requiredEnv: ["GOOGLE_BOOKS_API_KEY"],

  async search(query, ctx) {
    const data = await get(ctx, "volumes", { q: query.title, printType: "books", maxResults: "15" });
    return list(obj(data).items).flatMap((item): Candidate[] => {
      const volumeId = id(item.id);
      const info = obj(item.volumeInfo);
      const title = str(info.title);
      if (!volumeId || !title) return [];
      const publisher = str(info.publisher);
      return [
        {
          provider: "googlebooks",
          external_id: volumeId,
          media_type: "book",
          title,
          original_title: null,
          alt_titles: fullTitle(info) === title ? [] : [fullTitle(info)!],
          year: parseYear(info.publishedDate),
          cover_url: cover(info),
          description: toPlainText(info.description),
          creators: strings(info.authors).slice(0, 5),
          source_url: pageUrl(volumeId),
          note: publisher ? `Издание: ${publisher}` : "Издание",
        },
      ];
    });
  },

  async details(externalId, ctx) {
    assertId(externalId, /^[\w-]{1,40}$/);
    const info = obj(obj(await get(ctx, `volumes/${externalId}`)).volumeInfo);
    const title = fullTitle(info);
    if (!title) throw new ProviderError("bad_response", "no title");
    const url = pageUrl(externalId);
    const score = num(info.averageRating);
    const votes = num(info.ratingsCount);
    const pages = num(info.pageCount);
    const publisher = str(info.publisher);
    const metadata: WorkMetadata["metadata"] = {};
    if (pages) metadata.pages = pages;
    return {
      media_type: "book",
      display_title: title,
      original_title: null,
      alt_titles: [],
      description: toPlainText(info.description),
      release_date: parseDate(info.publishedDate),
      release_year: parseYear(info.publishedDate),
      cover_url: cover(info),
      genres: normalizeGenres(
        strings(info.categories).flatMap((c) => c.split(" / ")),
        { onlyKnown: true },
      ).slice(0, 8),
      people: [
        ...strings(info.authors)
          .slice(0, 10)
          .map((name) => ({ name, role: "author" as const })),
        ...(publisher ? [{ name: publisher, role: "publisher" as const }] : []),
      ],
      ratings:
        score !== null && votes
          ? [
              {
                provider: "googlebooks",
                source_name: "Читатели Google Books",
                kind: "audience",
                score,
                scale_max: 5,
                vote_count: votes,
                source_url: url,
              },
            ]
          : [],
      external: { provider: "googlebooks", external_id: externalId, source_url: url },
      metadata,
    };
  },
};
