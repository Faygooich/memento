// Общие типы каталога. Файл используется и Edge Function (Deno), и браузером, и тестами.

export const MEDIA_TYPES = ["movie", "series", "anime", "cartoon", "animated_series", "game", "book", "manga"] as const;
export type MediaType = (typeof MEDIA_TYPES)[number];

export type ProviderId = "tmdb" | "igdb" | "openlibrary" | "googlebooks" | "mangaupdates";

export type PersonRole =
  | "author"
  | "artist"
  | "director"
  | "creator"
  | "writer"
  | "composer"
  | "developer"
  | "publisher"
  | "studio"
  | "actor"
  | "voice_actor"
  | "other";

export interface Person {
  name: string;
  role: PersonRole;
  character_name?: string | null;
  external_person_id?: string | null;
}

export interface ExternalRating {
  provider: string;
  source_name: string;
  /** critics — рецензенты; audience — пользователи сервиса. Никогда не смешиваются. */
  kind: "critics" | "audience";
  score: number;
  scale_max: number;
  vote_count: number | null;
  source_url: string | null;
}

/** Вариант из поиска: ровно столько, чтобы человек узнал произведение. */
export interface Candidate {
  provider: ProviderId;
  external_id: string;
  media_type: MediaType;
  title: string;
  original_title: string | null;
  alt_titles: string[];
  year: number | null;
  cover_url: string | null;
  description: string | null;
  creators: string[];
  source_url: string;
  /** Уточнение из каталога: «Ремейк», «DLC», «Manhwa». */
  note: string | null;
}

export interface RankedCandidate extends Candidate {
  score: number;
  reasons: string[];
  is_best: boolean;
}

/** Полные метаданные; формат совпадает с аргументом SQL-функций save_work и apply_metadata. */
export interface WorkMetadata {
  media_type: MediaType;
  display_title: string;
  original_title: string | null;
  alt_titles: string[];
  description: string | null;
  release_date: string | null;
  release_year: number | null;
  cover_url: string | null;
  genres: string[];
  people: Person[];
  ratings: ExternalRating[];
  external: { provider: ProviderId; external_id: string; source_url: string };
  metadata: Record<string, string | number>;
}

export interface SoundtrackCandidate {
  title: string;
  artist: string | null;
  year: number | null;
  url: string;
  link_type: "album";
  source_provider: "musicbrainz";
}

export type SourceStatus =
  "ok" | "not_configured" | "rate_limited" | "timeout" | "unavailable" | "bad_response" | "not_found";

export interface SourceReport {
  provider: string;
  name: string;
  status: SourceStatus;
}

export interface SearchQuery {
  /** Текст как введён пользователем. */
  text: string;
  /** Текст без года, если год распознан. */
  title: string;
  year: number | null;
  media_type: MediaType | null;
}

export interface AdapterContext {
  env: (key: string) => string | undefined;
  fetch: typeof fetch;
}

export interface CatalogAdapter {
  id: ProviderId;
  name: string;
  mediaTypes: readonly MediaType[];
  requiredEnv: readonly string[];
  search(query: SearchQuery, ctx: AdapterContext): Promise<Candidate[]>;
  details(externalId: string, ctx: AdapterContext): Promise<WorkMetadata>;
}
