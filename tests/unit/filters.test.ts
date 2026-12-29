import { describe, expect, it } from "vitest";
import { clearFilters, countActive, parseFilters, serializeFilters, toSearchArgs } from "@/domain/filters";

const parse = (query: string) => parseFilters(new URLSearchParams(query));

describe("фильтры в адресе", () => {
  it("переживают запись и чтение", () => {
    const query =
      "q=дюна&type=movie%2Cbook&status=completed&genre=драма&genre=научная+фантастика&from=1960&to=2021&rmin=7.5&sort=title&dir=desc&page=3";
    const filters = parse(query);
    expect(filters).toMatchObject({
      query: "дюна",
      types: ["movie", "book"],
      genres: ["драма", "научная фантастика"],
      ratingMin: 7.5,
      page: 3,
    });
    expect(parseFilters(serializeFilters(filters))).toEqual(filters);
  });

  it("отбрасывают мусор вместо падения", () => {
    const filters = parse(
      "type=movie,<script>&status=nope&from=abc&to=99999&rmin=0&rmax=11&sort=position&dir=up&page=-4",
    );
    expect(filters).toMatchObject({
      types: ["movie"],
      statuses: [],
      yearFrom: null,
      yearTo: null,
      ratingMin: null,
      ratingMax: null,
      page: 1,
    });
    expect(filters.sort).toEqual({ by: "added_at", dir: "desc" });
  });

  it("«без оценки» несовместимо с границами оценки", () => {
    expect(parse("unrated=1&rmin=5")).toMatchObject({ unrated: true, ratingMin: null });
  });

  it("чистый адрес для значений по умолчанию, сброс сохраняет сортировку", () => {
    expect(serializeFilters(parse("")).toString()).toBe("");
    const cleared = clearFilters(parse("type=game&unrated=1&sort=rating&dir=asc"));
    expect(countActive(cleared)).toBe(0);
    expect(cleared.sort).toEqual({ by: "rating", dir: "asc" });
  });

  it("пустые списки уходят в базу как «без ограничения», страница — как смещение", () => {
    expect(toSearchArgs(parse("page=3"))).toMatchObject({
      p_types: null,
      p_genres: null,
      p_query: null,
      p_limit: 48,
      p_offset: 96,
    });
  });
});
