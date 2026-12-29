import type { AdapterContext, Candidate, CatalogAdapter, MediaType, SourceReport } from "./types.ts";
import { MEDIA_TYPES } from "./types.ts";
import { ProviderError } from "./http.ts";
import { parseSearchQuery, rankCandidates } from "./matching.ts";
import { normalizeTitle } from "./text.ts";
import { tmdb } from "./adapters/tmdb.ts";
import { igdb } from "./adapters/igdb.ts";
import { openLibrary } from "./adapters/openlibrary.ts";
import { googleBooks } from "./adapters/googlebooks.ts";
import { mangaUpdates } from "./adapters/mangaupdates.ts";
import { searchSoundtracks } from "./adapters/musicbrainz.ts";

/** Новый источник = новый файл адаптера и строка здесь. */
export const ADAPTERS: readonly CatalogAdapter[] = [tmdb, igdb, openLibrary, googleBooks, mangaUpdates];

const DAY = 24 * 60 * 60;
const CACHE_TTL = { search: DAY, details: DAY, soundtracks: 7 * DAY };
/** Меняется вместе с форматом нормализованных данных, чтобы старый кэш не читался. */
const CACHE_VERSION = "v3";

export interface CatalogDeps extends AdapterContext {
  /** Проверенный идентификатор пользователя или null. */
  authenticate(request: Request): Promise<string | null>;
  consumeQuota(userId: string): Promise<boolean>;
  cache: {
    get(key: string): Promise<unknown>;
    set(key: string, provider: string, payload: unknown, ttlSeconds: number): Promise<void>;
  };
  log(event: Record<string, unknown>): void;
}

class RequestError extends Error {
  readonly status: number;
  readonly code: string;
  constructor(status: number, code: string) {
    super(code);
    this.status = status;
    this.code = code;
  }
}

const isConfigured = (adapter: CatalogAdapter, deps: AdapterContext) =>
  adapter.requiredEnv.every((key) => deps.env(key));

/** Кэш — ускоритель: его сбой не должен ломать поиск. */
async function cached<T>(
  deps: CatalogDeps,
  provider: string,
  key: string,
  ttl: number,
  load: () => Promise<T>,
): Promise<T> {
  const fullKey = `${CACHE_VERSION}:${provider}:${key}`;
  const hit = await deps.cache.get(fullKey).catch(() => null);
  if (hit !== null && hit !== undefined) return hit as T;
  const value = await load();
  await deps.cache.set(fullKey, provider, value, ttl).catch(() => deps.log({ event: "cache_write_failed", provider }));
  return value;
}

function text(value: unknown, max: number): string {
  if (typeof value !== "string" || !value.trim() || value.length > max) throw new RequestError(400, "invalid_request");
  return value.trim();
}

function mediaType(value: unknown): MediaType | null {
  if (value === null || value === undefined) return null;
  const found = MEDIA_TYPES.find((type) => type === value);
  if (!found) throw new RequestError(400, "invalid_request");
  return found;
}

function errorStatus(error: unknown): Exclude<SourceReport["status"], "ok"> {
  return error instanceof ProviderError ? error.status : "bad_response";
}

async function search(body: Record<string, unknown>, deps: CatalogDeps) {
  const query = parseSearchQuery(text(body.query, 200), mediaType(body.media_type));
  const adapters = ADAPTERS.filter((a) => query.media_type === null || a.mediaTypes.includes(query.media_type));
  const results = await Promise.all(
    adapters.map(async (adapter): Promise<{ items: Candidate[]; report: SourceReport }> => {
      const report = { provider: adapter.id, name: adapter.name };
      if (!isConfigured(adapter, deps)) return { items: [], report: { ...report, status: "not_configured" } };
      try {
        const key = `search:${query.media_type ?? "any"}:${query.year ?? ""}:${normalizeTitle(query.text) || query.text}`;
        const items = await cached(deps, adapter.id, key, CACHE_TTL.search, () => adapter.search(query, deps));
        return { items, report: { ...report, status: "ok" } };
      } catch (error) {
        const status = errorStatus(error);
        deps.log({
          event: "provider_error",
          action: "search",
          provider: adapter.id,
          status,
          message: (error as Error).message,
        });
        return { items: [], report: { ...report, status } };
      }
    }),
  );
  return {
    candidates: rankCandidates(
      query,
      results.map((r) => r.items),
    ).slice(0, 40),
    sources: results.map((r) => r.report),
  };
}

async function details(body: Record<string, unknown>, deps: CatalogDeps) {
  const adapter = ADAPTERS.find((a) => a.id === body.provider);
  if (!adapter) throw new RequestError(400, "invalid_request");
  const externalId = text(body.external_id, 200);
  if (!isConfigured(adapter, deps)) throw new ProviderError("not_configured", "adapter is not configured");
  return {
    work: await cached(deps, adapter.id, `details:${externalId}`, CACHE_TTL.details, () =>
      adapter.details(externalId, deps),
    ),
  };
}

async function soundtracks(body: Record<string, unknown>, deps: CatalogDeps) {
  const title = text(body.title, 500);
  return {
    candidates: await cached(deps, "musicbrainz", `soundtracks:${normalizeTitle(title)}`, CACHE_TTL.soundtracks, () =>
      searchSoundtracks(title, deps),
    ),
  };
}

function providers(deps: CatalogDeps) {
  return {
    providers: ADAPTERS.map((a) => ({
      id: a.id,
      name: a.name,
      media_types: a.mediaTypes,
      configured: isConfigured(a, deps),
    })),
    // Подменённые адреса бывают только в тестовом окружении; интерфейс обязан это показать.
    test_mode: [
      "TMDB_BASE_URL",
      "IGDB_BASE_URL",
      "OPENLIBRARY_BASE_URL",
      "GOOGLE_BOOKS_BASE_URL",
      "MANGAUPDATES_BASE_URL",
      "MUSICBRAINZ_BASE_URL",
    ].some((key) => !!deps.env(key)),
  };
}

export function corsHeaders(request: Request, env: AdapterContext["env"]): Record<string, string> {
  const allowed = (env("ALLOWED_ORIGINS") ?? "*").split(",").map((origin) => origin.trim());
  const origin = request.headers.get("Origin") ?? "";
  const value = allowed.includes("*") ? "*" : allowed.includes(origin) ? origin : null;
  return {
    ...(value ? { "Access-Control-Allow-Origin": value } : {}),
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    Vary: "Origin",
  };
}

export async function handleCatalogRequest(request: Request, deps: CatalogDeps): Promise<Response> {
  const cors = corsHeaders(request, deps.env);
  const reply = (status: number, body: unknown) => Response.json(body, { status, headers: cors });
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
  if (request.method !== "POST") return reply(405, { error: "method_not_allowed" });

  try {
    const userId = await deps.authenticate(request);
    if (!userId) return reply(401, { error: "not_authenticated" });

    const raw = await request.text();
    if (raw.length > 5000) return reply(413, { error: "invalid_request" });
    let body: Record<string, unknown>;
    try {
      body = JSON.parse(raw);
    } catch {
      return reply(400, { error: "invalid_request" });
    }
    if (typeof body !== "object" || body === null) return reply(400, { error: "invalid_request" });

    if (body.action === "providers") return reply(200, providers(deps));
    if (body.action !== "search" && body.action !== "details" && body.action !== "soundtracks") {
      return reply(400, { error: "invalid_request" });
    }
    if (!(await deps.consumeQuota(userId))) return reply(429, { error: "too_many_requests" });
    if (body.action === "search") return reply(200, await search(body, deps));
    if (body.action === "details") return reply(200, await details(body, deps));
    return reply(200, await soundtracks(body, deps));
  } catch (error) {
    if (error instanceof RequestError) return reply(error.status, { error: error.code });
    if (error instanceof ProviderError) {
      deps.log({ event: "provider_error", status: error.status, message: error.message });
      return reply(error.status === "not_found" ? 404 : 502, { error: `source_${error.status}` });
    }
    deps.log({ event: "internal_error", message: error instanceof Error ? error.message : "unknown" });
    return reply(500, { error: "internal_error" });
  }
}
