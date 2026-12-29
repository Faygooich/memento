// Тестовый двойник внешних каталогов. Отвечает по тем же путям, что и настоящие API,
// поэтому в тестах работает настоящий код адаптеров. Сбои включаются через /__control.
import { createServer } from "node:http";
import * as data from "./data.ts";

const port = Number(process.env.MOCK_PORT ?? 4010);
let down = new Set<string>();
const hits: Record<string, number> = {};

const normalize = (value: string) => value.toLowerCase().replace(/ё/g, "е");
const matches = (query: string, ...names: unknown[]) =>
  normalize(query)
    .split(/\s+/)
    .every((word) => names.flat().some((name) => typeof name === "string" && normalize(name).includes(word)));

type Reply = [status: number, body: unknown];

function route(service: string, path: string, params: URLSearchParams, body: string): Reply {
  if (service === "tmdb") {
    const query = params.get("query") ?? "";
    const year = params.get("year") ?? params.get("first_air_date_year");
    if (path === "/3/search/movie") {
      return [
        200,
        {
          results: data.MOVIES.filter(
            (m) => matches(query, m.title, m.original_title) && (!year || m.release_date.startsWith(year)),
          ),
        },
      ];
    }
    if (path === "/3/search/tv") {
      return [
        200,
        {
          results: data.SERIES.filter(
            (m) => matches(query, m.name, m.original_name) && (!year || m.first_air_date.startsWith(year)),
          ),
        },
      ];
    }
    const [, kind, id] = /^\/3\/(movie|tv)\/(\d+)$/.exec(path) ?? [];
    const item = id && (kind === "movie" ? data.MOVIE_DETAILS : data.TV_DETAILS)[id];
    return item ? [200, item] : [404, {}];
  }
  if (service === "twitch") return [200, { access_token: "test-token", expires_in: 5000000 }];
  if (service === "igdb") {
    const id = /where id = (\d+)/.exec(body)?.[1];
    if (id) return [200, data.GAMES.filter((g) => String(g.id) === id)];
    const query = /search "([^"]*)"/.exec(body)?.[1] ?? "";
    return [
      200,
      data.GAMES.filter((g) =>
        matches(
          query,
          g.name,
          g.alternative_names.map((n) => n.name),
        ),
      ),
    ];
  }
  if (service === "openlibrary") {
    if (path === "/search.json") {
      const query = params.get("q") ?? "";
      const key = /^key:(.+)$/.exec(query)?.[1];
      return [
        200,
        {
          docs: data.BOOKS.filter((b) =>
            key
              ? b.key === key
              : matches(
                  query,
                  b.title,
                  b.alternative_title,
                  b.author_name,
                  b.editions?.docs.map((e) => e.title),
                ),
          ),
        },
      ];
    }
    const item = data.BOOK_DETAILS[/^\/works\/(\w+)\.json$/.exec(path)?.[1] ?? ""];
    return item ? [200, item] : [404, {}];
  }
  if (service === "mangaupdates") {
    if (path === "/v1/series/search") {
      const query = JSON.parse(body).search as string;
      return [200, { results: data.MANGA.filter((m) => matches(query, m.record.title, m.hit_title)) }];
    }
    const item = data.MANGA_DETAILS[path.split("/").at(-1)!];
    return item ? [200, item] : [404, {}];
  }
  if (service === "musicbrainz")
    return [200, /dune/i.test(params.get("query") ?? "") ? data.SOUNDTRACKS : { "release-groups": [] }];
  return [404, {}];
}

createServer((request, response) => {
  let body = "";
  request.on("data", (chunk) => (body += chunk));
  request.on("end", () => {
    const url = new URL(request.url ?? "/", "http://mock");
    const send = (status: number, payload: unknown) => {
      response.writeHead(status, { "Content-Type": "application/json" });
      response.end(JSON.stringify(payload));
    };
    if (url.pathname === "/__control") {
      if (request.method === "POST") down = new Set(JSON.parse(body).down as string[]);
      return send(200, { down: [...down], hits });
    }
    const [, service = "", rest = "/"] = /^\/([a-z]+)(\/.*)?$/.exec(url.pathname) ?? [];
    hits[service] = (hits[service] ?? 0) + 1;
    if (down.has(service)) return send(503, { error: "simulated outage" });
    send(...route(service, rest, url.searchParams, body));
  });
}).listen(port, "0.0.0.0", () => console.log(`mock catalogues on :${port}`));
