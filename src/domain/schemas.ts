// Формат ответов сервера. Всё, что приходит извне, проверяется до попадания в интерфейс.
import { z } from "zod";
import { MEDIA_TYPES, STATUSES } from "./media.ts";
import { smartRules } from "./rules.ts";
import type { PersonRole } from "@shared/types.ts";

const mediaType = z.enum(MEDIA_TYPES);
const status = z.enum(STATUSES);
export const personRole = z.enum([
  "author",
  "artist",
  "director",
  "creator",
  "writer",
  "composer",
  "developer",
  "publisher",
  "studio",
  "actor",
  "voice_actor",
  "other",
] satisfies PersonRole[]);

export const libraryItem = z.object({
  work_id: z.string(),
  media_type: mediaType,
  display_title: z.string(),
  original_title: z.string().nullable(),
  cover_url: z.string().nullable(),
  release_year: z.number().nullable(),
  status,
  personal_rating: z.number().nullable(),
  /** Оценка каталога, с которым связано произведение. null — связи нет или там ещё не оценили. */
  site_rating: z.object({ provider: z.string(), score: z.number(), scale_max: z.number() }).nullable(),
  has_notes: z.boolean(),
  genres: z.array(z.string()),
  added_at: z.string(),
  updated_at: z.string(),
});
export type LibraryItem = z.infer<typeof libraryItem>;

export const libraryPage = z.object({ total: z.number(), items: z.array(libraryItem) });
export type LibraryPage = z.infer<typeof libraryPage>;

export const facets = z.object({
  total: z.number(),
  genres: z.array(z.object({ name: z.string(), count: z.number() })),
  year_min: z.number().nullable(),
  year_max: z.number().nullable(),
});

const person = z.object({
  id: z.string(),
  name: z.string(),
  role: personRole,
  character_name: z.string().nullable(),
  external_person_id: z.string().nullable(),
});

const rating = z.object({
  id: z.string(),
  provider: z.string(),
  source_name: z.string(),
  kind: z.enum(["critics", "audience"]),
  score: z.number(),
  scale_max: z.number(),
  vote_count: z.number().nullable(),
  source_url: z.string().nullable(),
  retrieved_at: z.string(),
});
export type WorkRating = z.infer<typeof rating>;

const soundtrack = z.object({
  id: z.string(),
  title: z.string(),
  artist: z.string().nullable(),
  url: z.string(),
  link_type: z.enum(["album", "track", "playlist", "other"]),
  source_provider: z.string(),
});
export type Soundtrack = z.infer<typeof soundtrack>;

export const work = z.object({
  id: z.string(),
  media_type: mediaType,
  display_title: z.string(),
  original_title: z.string().nullable(),
  description: z.string().nullable(),
  release_date: z.string().nullable(),
  release_year: z.number().nullable(),
  cover_url: z.string().nullable(),
  metadata: z.record(z.string(), z.unknown()),
  locked_fields: z.array(z.string()),
  alt_titles: z.array(z.string()),
  genres: z.array(z.string()),
  people: z.array(person),
  external_ids: z.array(
    z.object({
      provider: z.string(),
      external_id: z.string(),
      source_url: z.string().nullable(),
      last_synced_at: z.string(),
    }),
  ),
  ratings: z.array(rating),
  soundtracks: z.array(soundtrack),
  collections: z.array(z.object({ id: z.string(), name: z.string() })),
  status,
  personal_rating: z.number().nullable(),
  notes: z.string(),
  /** Не показывать друзьям. */
  added_at: z.string(),
  updated_at: z.string(),
});
export type Work = z.infer<typeof work>;

export const SORT_FIELDS = ["position", "added_at", "updated_at", "title", "year", "rating"] as const;
export const sortConfig = z.object({ by: z.enum(SORT_FIELDS), dir: z.enum(["asc", "desc"]) });
export type SortConfig = z.infer<typeof sortConfig>;

export const collection = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string(),
  collection_type: z.enum(["manual", "smart"]),
  rules: smartRules.nullable(),
  sort_config: sortConfig,
  is_pinned: z.boolean(),
  count: z.number(),
  previews: z.array(
    z.object({
      work_id: z.string(),
      display_title: z.string(),
      media_type: mediaType,
      cover_url: z.string().nullable(),
    }),
  ),
});
export type Collection = z.infer<typeof collection>;

export const similarWork = z.object({
  work_id: z.string(),
  display_title: z.string(),
  release_year: z.number().nullable(),
  media_type: mediaType,
});

const counts = z.record(z.string(), z.number());
export const stats = z.object({
  total: z.number(),
  rated: z.number(),
  average_rating: z.number().nullable(),
  by_type: counts,
  by_status: counts,
  by_rating: counts,
  top_genres: z.array(z.object({ name: z.string(), count: z.number() })),
  by_month: counts,
});
export type Stats = z.infer<typeof stats>;

// --- Ответы функции catalog ------------------------------------------------

const providerId = z.enum(["tmdb", "igdb", "openlibrary", "googlebooks", "mangaupdates"]);

export const candidate = z.object({
  provider: providerId,
  external_id: z.string(),
  media_type: mediaType,
  title: z.string(),
  original_title: z.string().nullable(),
  alt_titles: z.array(z.string()),
  year: z.number().nullable(),
  cover_url: z.string().nullable(),
  description: z.string().nullable(),
  creators: z.array(z.string()),
  source_url: z.string(),
  note: z.string().nullable(),
  score: z.number(),
  reasons: z.array(z.string()),
  is_best: z.boolean(),
});
export type SearchCandidate = z.infer<typeof candidate>;

export const searchResult = z.object({
  candidates: z.array(candidate),
  sources: z.array(z.object({ provider: z.string(), name: z.string(), status: z.string() })),
});
export type SearchResult = z.infer<typeof searchResult>;

export const workMetadata = z.object({
  media_type: mediaType,
  display_title: z.string(),
  original_title: z.string().nullable(),
  alt_titles: z.array(z.string()),
  description: z.string().nullable(),
  release_date: z.string().nullable(),
  release_year: z.number().nullable(),
  cover_url: z.string().nullable(),
  genres: z.array(z.string()),
  people: z.array(
    z.object({
      name: z.string(),
      role: personRole,
      character_name: z.string().nullish(),
      external_person_id: z.string().nullish(),
    }),
  ),
  ratings: z.array(
    z.object({
      provider: z.string(),
      source_name: z.string(),
      kind: z.enum(["critics", "audience"]),
      score: z.number(),
      scale_max: z.number(),
      vote_count: z.number().nullable(),
      source_url: z.string().nullable(),
    }),
  ),
  external: z.object({ provider: providerId, external_id: z.string(), source_url: z.string() }),
  metadata: z.record(z.string(), z.union([z.string(), z.number()])),
});
export type Metadata = z.infer<typeof workMetadata>;

export const soundtrackCandidates = z.array(
  z.object({
    title: z.string(),
    artist: z.string().nullable(),
    year: z.number().nullable(),
    url: z.string(),
    link_type: z.literal("album"),
    source_provider: z.literal("musicbrainz"),
  }),
);

export const providerList = z.object({
  providers: z.array(
    z.object({ id: z.string(), name: z.string(), media_types: z.array(mediaType), configured: z.boolean() }),
  ),
  test_mode: z.boolean(),
});
