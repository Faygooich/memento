import { normalizeTitle } from "./text.ts";

// Источники называют одно и то же по-разному и на разных языках. Словарь сводит
// известные варианты к одному русскому названию, чтобы фильтр не распадался на дубли.
const GENRES: Record<string, string[]> = {
  Боевик: ["action", "боевик и приключения", "экшен"],
  Приключения: ["adventure", "adventure stories", "adventure fiction"],
  Комедия: ["comedy", "humor", "humorous fiction", "humorous stories", "gag humor"],
  Драма: ["drama"],
  Криминал: ["crime", "crime fiction"],
  Детектив: [
    "mystery",
    "detective and mystery stories",
    "mystery fiction",
    "detective",
    "mystery and detective stories",
  ],
  Документальный: ["documentary"],
  Семейный: ["family"],
  Фэнтези: ["fantasy", "fantasy fiction", "epic fantasy"],
  Фантастика: [
    "science fiction",
    "sci fi",
    "sci fi and fantasy",
    "нф и фэнтези",
    "научная фантастика",
    "science fiction general",
  ],
  История: ["history", "historical", "historical fiction", "историческии"],
  Ужасы: ["horror", "horror stories", "horror fiction", "horror tales"],
  Музыка: ["music", "музыкальныи"],
  Мелодрама: ["romance", "love stories", "romance fiction", "романтика"],
  Триллер: ["thriller", "thrillers", "suspense fiction", "suspense", "psychological thriller"],
  Военный: ["war", "war stories", "war and politics", "война и политика"],
  Вестерн: ["western", "westerns", "western stories"],
  Анимация: ["animation", "мультфильм"],
  Детский: ["kids", "children s fiction", "juvenile fiction"],
  "Реалити-шоу": ["reality"],
  "Ток-шоу": ["talk"],
  "Мыльная опера": ["soap"],
  Новости: ["news"],
  Телефильм: ["tv movie", "телевизионныи фильм"],
  Шутер: ["shooter"],
  "Ролевая игра": ["role playing rpg", "rpg"],
  Стратегия: ["strategy"],
  "Стратегия в реальном времени": ["real time strategy rts"],
  "Пошаговая стратегия": ["turn based strategy tbs"],
  Тактика: ["tactical"],
  Симулятор: ["simulator"],
  Спорт: ["sport", "sports"],
  Гонки: ["racing"],
  Головоломка: ["puzzle"],
  Платформер: ["platform"],
  Файтинг: ["fighting"],
  Слэшер: ["hack and slash beat em up"],
  Инди: ["indie"],
  Аркада: ["arcade"],
  "Визуальная новелла": ["visual novel"],
  Квест: ["point and click"],
  "Карточная игра": ["card and board game"],
  MOBA: ["moba"],
  Викторина: ["quiz trivia"],
  Пинбол: ["pinball"],
  Классика: ["classics", "classic literature", "classic"],
  Поэзия: ["poetry"],
  Пьеса: ["plays", "drama plays"],
  Биография: ["biography", "autobiography", "biography and autobiography"],
  Философия: ["philosophy"],
  Психология: ["psychology", "psychological", "психологическое"],
  Антиутопия: ["dystopias", "dystopian", "dystopian fiction"],
  Сатира: ["satire", "political satire"],
  Рассказы: ["short stories"],
  Повседневность: ["slice of life"],
  Сверхъестественное: ["supernatural"],
  "Боевые искусства": ["martial arts"],
  Меха: ["mecha"],
  Школа: ["school life"],
  Сёнэн: ["shounen", "shonen"],
  Сёдзё: ["shoujo", "shojo"],
  Сэйнэн: ["seinen"],
  Дзёсэй: ["josei"],
  Трагедия: ["tragedy"],
  Гарем: ["harem"],
  "Для взрослых": ["mature", "adult"],
};

const LOOKUP = new Map<string, string>();
for (const [name, aliases] of Object.entries(GENRES)) {
  LOOKUP.set(normalizeTitle(name), name);
  for (const alias of aliases) LOOKUP.set(normalizeTitle(alias), name);
}

/** Известный жанр → каноническое имя; неизвестный — как есть либо (onlyKnown) отбрасывается. */
export function normalizeGenres(values: Iterable<unknown>, options: { onlyKnown?: boolean } = {}): string[] {
  const result = new Map<string, string>();
  for (const value of values) {
    if (typeof value !== "string") continue;
    const key = normalizeTitle(value);
    if (!key) continue;
    const known = LOOKUP.get(key);
    if (!known && options.onlyKnown) continue;
    const trimmed = value.trim();
    const name = known ?? (trimmed[0]!.toUpperCase() + trimmed.slice(1)).slice(0, 100);
    result.set(normalizeTitle(name), name);
  }
  return [...result.values()].slice(0, 30);
}
