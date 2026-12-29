import type { AdapterContext, Candidate, CatalogAdapter, ExternalRating, Person } from "../types.ts";
import { assertId, id, list, num, obj, ProviderError, requestJson, requireEnv, str, type Json } from "../http.ts";
import { httpsUrl, toPlainText, uniqueTitles } from "../text.ts";
import { normalizeGenres } from "../genres.ts";

const GAME_TYPES: Record<number, string> = {
  1: "DLC",
  2: "Дополнение",
  3: "Сборник",
  4: "Самостоятельное дополнение",
  5: "Мод",
  6: "Эпизод",
  7: "Сезон",
  8: "Ремейк",
  9: "Ремастер",
  10: "Расширенное издание",
  11: "Порт",
  12: "Форк",
  13: "Набор",
  14: "Обновление",
};

// Токен приложения живёт около двух месяцев. Держим в памяти процесса: в базу секреты не пишем.
let cachedToken: { clientId: string; value: string; expiresAt: number } | null = null;

async function getToken(ctx: AdapterContext, clientId: string): Promise<string> {
  if (cachedToken?.clientId === clientId && cachedToken.expiresAt > Date.now()) return cachedToken.value;
  const secret = requireEnv(ctx.env, "IGDB_CLIENT_SECRET");
  const base = ctx.env("TWITCH_AUTH_URL") ?? "https://id.twitch.tv/oauth2/token";
  const data = obj(
    await requestJson(base, {
      fetch: ctx.fetch,
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: clientId,
        client_secret: secret,
        grant_type: "client_credentials",
      }).toString(),
    }).catch((error) => {
      // Twitch отвечает 400 на неверный client_id.
      if (error instanceof ProviderError && error.status === "bad_response")
        throw new ProviderError("not_configured", "Twitch rejected credentials");
      throw error;
    }),
  );
  const value = str(data.access_token);
  if (!value) throw new ProviderError("bad_response", "no access token");
  cachedToken = { clientId, value, expiresAt: Date.now() + Math.max(60, (num(data.expires_in) ?? 3600) - 300) * 1000 };
  return value;
}

export function resetIgdbToken(): void {
  cachedToken = null;
}

async function queryGames(ctx: AdapterContext, body: string): Promise<Json[]> {
  const clientId = requireEnv(ctx.env, "IGDB_CLIENT_ID");
  const base = ctx.env("IGDB_BASE_URL") ?? "https://api.igdb.com";
  const run = async () => {
    const token = await getToken(ctx, clientId);
    return list(
      await requestJson(`${base}/v4/games`, {
        fetch: ctx.fetch,
        method: "POST",
        headers: { "Client-ID": clientId, Authorization: `Bearer ${token}`, "Content-Type": "text/plain" },
        body,
      }),
    );
  };
  try {
    return await run();
  } catch (error) {
    // Токен могли отозвать раньше срока: один раз берём новый.
    if (error instanceof ProviderError && error.status === "not_configured" && cachedToken) {
      cachedToken = null;
      return await run();
    }
    throw error;
  }
}

const quote = (text: string) => `"${text.replace(/[\\"]/g, " ").trim()}"`;

function companies(game: Json): Person[] {
  const result: Person[] = [];
  for (const item of list(game.involved_companies)) {
    const name = str(obj(item.company).name);
    if (!name) continue;
    if (item.developer === true) result.push({ name, role: "developer" });
    if (item.publisher === true) result.push({ name, role: "publisher" });
  }
  return result.sort((a, b) => a.role.localeCompare(b.role));
}

const cover = (game: Json) => {
  const image = str(obj(game.cover).image_id);
  return image && /^\w+$/.test(image) ? `https://images.igdb.com/igdb/image/upload/t_cover_big_2x/${image}.jpg` : null;
};
const releaseDate = (game: Json) => {
  const seconds = num(game.first_release_date);
  return seconds === null ? null : new Date(seconds * 1000).toISOString().slice(0, 10);
};
const altNames = (game: Json) => [
  ...list(game.game_localizations).map((item) => item.name),
  ...list(game.alternative_names).map((item) => item.name),
];
const sourceUrl = (game: Json) => httpsUrl(game.url) ?? "https://www.igdb.com/";

const FIELDS =
  "fields name, url, summary, first_release_date, game_type, cover.image_id, alternative_names.name, " +
  "game_localizations.name, involved_companies.developer, involved_companies.publisher, involved_companies.company.name";

export const igdb: CatalogAdapter = {
  id: "igdb",
  name: "IGDB",
  mediaTypes: ["game"],
  requiredEnv: ["IGDB_CLIENT_ID", "IGDB_CLIENT_SECRET"],

  async search(query, ctx) {
    const games = await queryGames(ctx, `search ${quote(query.title)}; ${FIELDS}; limit 20;`);
    return games.flatMap((game): Candidate[] => {
      const gameId = id(game.id);
      const title = str(game.name);
      if (!gameId || !title) return [];
      const date = releaseDate(game);
      return [
        {
          provider: "igdb",
          external_id: gameId,
          media_type: "game",
          title,
          original_title: title,
          alt_titles: uniqueTitles(altNames(game), [title]).slice(0, 20),
          year: date ? Number(date.slice(0, 4)) : null,
          cover_url: cover(game),
          description: toPlainText(game.summary),
          creators: companies(game)
            .filter((p) => p.role === "developer")
            .map((p) => p.name),
          source_url: sourceUrl(game),
          note: GAME_TYPES[num(game.game_type) ?? 0] ?? null,
        },
      ];
    });
  },

  async details(externalId, ctx) {
    assertId(externalId, /^\d{1,12}$/);
    const [game] = await queryGames(
      ctx,
      `${FIELDS}, genres.name, aggregated_rating, aggregated_rating_count, rating, rating_count; where id = ${externalId}; limit 1;`,
    );
    const title = str(game?.name);
    if (!game || !title) throw new ProviderError("not_found", "no such game");

    const url = sourceUrl(game);
    const ratings: ExternalRating[] = [];
    const critics = num(game.aggregated_rating);
    const audience = num(game.rating);
    if (critics !== null) {
      ratings.push({
        provider: "igdb",
        source_name: "Критики (IGDB)",
        kind: "critics",
        score: round(critics),
        scale_max: 100,
        vote_count: num(game.aggregated_rating_count),
        source_url: url,
      });
    }
    if (audience !== null) {
      ratings.push({
        provider: "igdb",
        source_name: "Игроки IGDB",
        kind: "audience",
        score: round(audience),
        scale_max: 100,
        vote_count: num(game.rating_count),
        source_url: url,
      });
    }
    const date = releaseDate(game);
    return {
      media_type: "game",
      display_title: title,
      original_title: title,
      alt_titles: uniqueTitles(altNames(game), [title]).slice(0, 20),
      description: toPlainText(game.summary),
      release_date: date,
      release_year: date ? Number(date.slice(0, 4)) : null,
      cover_url: cover(game),
      genres: normalizeGenres(list(game.genres).map((g) => g.name)),
      people: companies(game),
      ratings,
      external: { provider: "igdb", external_id: externalId, source_url: url },
      metadata: {},
    };
  },
};

const round = (value: number) => Math.round(value * 10) / 10;
