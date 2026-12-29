import {
  Book,
  BookImage,
  Bookmark,
  Check,
  Film,
  Flower2,
  Gamepad2,
  Palette,
  Play,
  Tv,
  TvMinimalPlay,
  X,
  type Icon,
} from "@/components/icons";
import { MEDIA_TYPES, type MediaType, type PersonRole } from "@shared/types.ts";

export { MEDIA_TYPES, type MediaType };

interface MediaTypeInfo {
  label: string;
  plural: string;
  icon: Icon;
  /** Оттенок заглушки обложки (oklch). */
  hue: number;
}

/** Новая категория: строка в таблице media_types, код в MEDIA_TYPES и запись здесь. */
export const MEDIA: Record<MediaType, MediaTypeInfo> = {
  movie: { label: "Фильм", plural: "Фильмы", icon: Film, hue: 25 },
  series: { label: "Сериал", plural: "Сериалы", icon: Tv, hue: 255 },
  anime: { label: "Аниме", plural: "Аниме", icon: Flower2, hue: 350 },
  cartoon: { label: "Мультфильм", plural: "Мультфильмы", icon: Palette, hue: 65 },
  animated_series: { label: "Мультсериал", plural: "Мультсериалы", icon: TvMinimalPlay, hue: 130 },
  game: { label: "Видеоигра", plural: "Видеоигры", icon: Gamepad2, hue: 295 },
  book: { label: "Книга", plural: "Книги", icon: Book, hue: 165 },
  manga: { label: "Манга", plural: "Манга", icon: BookImage, hue: 210 },
};

export const STATUSES = ["planned", "in_progress", "completed", "dropped"] as const;
export type Status = (typeof STATUSES)[number];

export const STATUS: Record<Status, { label: string; icon: Icon }> = {
  planned: { label: "Запланировано", icon: Bookmark },
  in_progress: { label: "В процессе", icon: Play },
  completed: { label: "Завершено", icon: Check },
  dropped: { label: "Заброшено", icon: X },
};

export const ROLES: Record<PersonRole, { label: string; plural: string }> = {
  author: { label: "Автор", plural: "Авторы" },
  artist: { label: "Художник", plural: "Художники" },
  director: { label: "Режиссёр", plural: "Режиссёры" },
  creator: { label: "Создатель", plural: "Создатели" },
  writer: { label: "Сценарист", plural: "Сценаристы" },
  composer: { label: "Композитор", plural: "Композиторы" },
  developer: { label: "Разработчик", plural: "Разработчики" },
  publisher: { label: "Издатель", plural: "Издатели" },
  studio: { label: "Студия", plural: "Студии" },
  actor: { label: "Актёр", plural: "В ролях" },
  voice_actor: { label: "Актёр озвучки", plural: "Озвучка и персонажи" },
  other: { label: "Участник", plural: "Другие участники" },
};
export const ROLE_CODES = Object.keys(ROLES) as PersonRole[];

export const PROVIDERS: Record<string, string> = {
  tmdb: "TMDB",
  igdb: "IGDB",
  openlibrary: "Open Library",
  googlebooks: "Google Books",
  mangaupdates: "MangaUpdates",
  musicbrainz: "MusicBrainz",
};
