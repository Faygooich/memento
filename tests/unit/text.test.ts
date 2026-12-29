import { describe, expect, it } from "vitest";
import {
  httpsUrl,
  normalizeTitle,
  parseDate,
  parseYear,
  toPlainText,
  markdownToPlainText,
  uniqueTitles,
} from "@shared/text.ts";
import { normalizeGenres } from "@shared/genres.ts";

describe("разметка в описаниях", () => {
  it("превращается в текст, ссылки теряют адрес, сноски исчезают", () => {
    expect(
      markdownToPlainText(
        "From [wikipedia](https://en.wikipedia.org/wiki/X):\n\n**Warning:** the *first* novel.[1](https://a.b) Second\\[2\\]\n\n---\n\n### Note",
      ),
    ).toBe("From wikipedia:\n\nWarning: the first novel. Second\n\nNote");
  });
  it("обычный текст не портит", () => {
    const text = "5 * 3 * 2, snake_case_name, [sic] и список:\n- раз";
    expect(markdownToPlainText(text)).toBe(text);
  });
});

describe("нормализация текста", () => {
  it("сводит регистр, ё, диакритику и пунктуацию", () => {
    expect(normalizeTitle("Унесённые   ПРИЗРАКАМИ!")).toBe(normalizeTitle("унесенные призраками"));
    expect(normalizeTitle("Pokémon: Red & Blue")).toBe("pokemon red and blue");
  });
  it("превращает HTML в текст и не пропускает скрипты", () => {
    expect(toPlainText("Раз<br>два<script>alert(1)</script> &amp; <b>три</b> &#1078;")).toBe("Раз\nдва & три ж");
    expect(toPlainText("  ")).toBeNull();
    expect(toPlainText(42)).toBeNull();
    expect(toPlainText("&#99999999;3 < 5")).toBe("3 < 5");
  });
  it("допускает только https", () => {
    expect(httpsUrl("http://a.com/x.jpg")).toBe("https://a.com/x.jpg");
    expect(httpsUrl("javascript:alert(1)")).toBeNull();
    expect(httpsUrl("data:text/html,1")).toBeNull();
    expect(httpsUrl(null)).toBeNull();
  });
  it("убирает повторы альтернативных названий", () => {
    expect(uniqueTitles(["Dune", "dune!", "Дюна", "", null], ["DUNE"])).toEqual(["Дюна"]);
  });
  it("не выдаёт неполную дату за точную", () => {
    expect(parseDate("1999-05")).toBeNull();
    expect(parseDate("2021-02-31")).toBeNull();
    expect(parseDate("2021-09-15")).toBe("2021-09-15");
    expect(parseYear("1999-05")).toBe(1999);
    expect(parseYear("")).toBeNull();
    expect(parseYear(undefined)).toBeNull();
  });
});

describe("жанры", () => {
  it("сводит синонимы разных источников к одному названию", () => {
    expect(normalizeGenres(["Science Fiction", "фантастика", "НФ и Фэнтези", "Sci-Fi"])).toEqual(["Фантастика"]);
    expect(normalizeGenres(["Role-playing (RPG)"])).toEqual(["Ролевая игра"]);
  });
  it("сохраняет неизвестные либо отбрасывает по требованию", () => {
    expect(normalizeGenres(["нуар"])).toEqual(["Нуар"]);
    expect(normalizeGenres(["Dune (Imaginary place)", "Dystopias"], { onlyKnown: true })).toEqual(["Антиутопия"]);
  });
});
