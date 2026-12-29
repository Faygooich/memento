// Точка входа Supabase Edge Function. Здесь только связь с окружением;
// вся логика — в ../_shared/catalog.ts, где она покрыта тестами.
import { handleCatalogRequest, type CatalogDeps } from "../_shared/catalog.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const REQUESTS_PER_MINUTE = Number(Deno.env.get("CATALOG_REQUESTS_PER_MINUTE") ?? 40);

/** Новые ключи приходят JSON-объектом, старые — отдельной переменной. */
function platformKey(named: string, legacy: string): string {
  try {
    const keys = JSON.parse(Deno.env.get(named) ?? "{}");
    if (typeof keys.default === "string") return keys.default;
  } catch {
    /* переменная не в формате JSON */
  }
  return Deno.env.get(legacy) ?? "";
}
const SECRET_KEY = platformKey("SUPABASE_SECRET_KEYS", "SUPABASE_SERVICE_ROLE_KEY");
const PUBLISHABLE_KEY = platformKey("SUPABASE_PUBLISHABLE_KEYS", "SUPABASE_ANON_KEY");

/** Привилегированный доступ. Используется только для provider_cache и consume_api_quota. */
function service(path: string, init: RequestInit = {}): Promise<Response> {
  const legacyJwt = SECRET_KEY.startsWith("ey");
  return fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    ...init,
    headers: {
      apikey: SECRET_KEY,
      ...(legacyJwt ? { Authorization: `Bearer ${SECRET_KEY}` } : {}),
      "Content-Type": "application/json",
      ...init.headers,
    },
    signal: AbortSignal.timeout(4000),
  });
}

const deps: CatalogDeps = {
  env: (key) => Deno.env.get(key) || undefined,
  fetch: (input, init) => fetch(input, init),

  async authenticate(request) {
    const authorization = request.headers.get("Authorization");
    if (!authorization) return null;
    // Подпись и отзыв сессии проверяет сервер авторизации, а не мы сами.
    const response = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
      headers: { Authorization: authorization, apikey: PUBLISHABLE_KEY },
      signal: AbortSignal.timeout(4000),
    });
    if (!response.ok) {
      await response.body?.cancel();
      return null;
    }
    const user = await response.json();
    return typeof user.id === "string" ? user.id : null;
  },

  async consumeQuota(userId) {
    const response = await service("rpc/consume_api_quota", {
      method: "POST",
      body: JSON.stringify({ p_user_id: userId, p_limit: REQUESTS_PER_MINUTE }),
    });
    if (!response.ok) throw new Error(`quota check failed: HTTP ${response.status}`);
    return (await response.json()) === true;
  },

  cache: {
    async get(key) {
      const query = new URLSearchParams({
        select: "payload",
        cache_key: `eq.${key}`,
        expires_at: `gt.${new Date().toISOString()}`,
      });
      const response = await service(`provider_cache?${query}`);
      if (!response.ok) throw new Error(`cache read failed: HTTP ${response.status}`);
      const rows = await response.json();
      return rows[0]?.payload ?? null;
    },
    async set(key, provider, payload, ttlSeconds) {
      const response = await service("provider_cache", {
        method: "POST",
        headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
        body: JSON.stringify({
          cache_key: key,
          provider,
          payload,
          created_at: new Date().toISOString(),
          expires_at: new Date(Date.now() + ttlSeconds * 1000).toISOString(),
        }),
      });
      if (!response.ok) throw new Error(`cache write failed: HTTP ${response.status}`);
    },
  },

  // Запросы пользователя и личные данные в журнал не пишем.
  log: (event) => console.log(JSON.stringify(event)),
};

Deno.serve((request) => handleCatalogRequest(request, deps));
