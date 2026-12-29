import type { AdapterContext, SoundtrackCandidate } from "../types.ts";
import { DEFAULT_USER_AGENT, list, obj, requestJson, str } from "../http.ts";
import { parseYear } from "../text.ts";

/** Альбомы с пометкой «soundtrack» в MusicBrainz (данные CC0). */
export async function searchSoundtracks(title: string, ctx: AdapterContext): Promise<SoundtrackCandidate[]> {
  const base = ctx.env("MUSICBRAINZ_BASE_URL") ?? "https://musicbrainz.org";
  const phrase = title.replace(/[\\"]/g, " ").trim();
  const params = new URLSearchParams({
    query: `releasegroup:"${phrase}" AND secondarytype:soundtrack`,
    fmt: "json",
    limit: "10",
  });
  const data = obj(
    await requestJson(`${base}/ws/2/release-group?${params}`, {
      fetch: ctx.fetch,
      headers: { "User-Agent": ctx.env("CATALOG_USER_AGENT") ?? DEFAULT_USER_AGENT },
      // MusicBrainz часто отвечает «занят» и просит не больше запроса в секунду.
      retries: 3,
      retryDelayMs: 1100,
    }),
  );
  return list(data["release-groups"]).flatMap((group): SoundtrackCandidate[] => {
    const mbid = str(group.id);
    const name = str(group.title);
    if (!mbid || !/^[0-9a-f-]{36}$/.test(mbid) || !name) return [];
    const artist = list(group["artist-credit"])
      .map((credit) => `${str(credit.name) ?? ""}${typeof credit.joinphrase === "string" ? credit.joinphrase : ""}`)
      .join("");
    return [
      {
        title: name,
        artist: artist || null,
        year: parseYear(group["first-release-date"]),
        url: `https://musicbrainz.org/release-group/${mbid}`,
        link_type: "album",
        source_provider: "musicbrainz",
      },
    ];
  });
}
