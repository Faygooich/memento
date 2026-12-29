// Контролируемые ответы внешних каталогов в формате настоящих API.
// Используются только тестами. В приложение и сборку не попадают.

const DUNE_2021 = {
  id: 438631,
  title: "Дюна",
  original_title: "Dune",
  original_language: "en",
  genre_ids: [878, 12],
  release_date: "2021-09-15",
  poster_path: "/dune2021.jpg",
  overview: "Наследник знаменитого дома Атрейдесов отправляется на опасную планету Арракис.",
};
const DUNE_1984 = {
  id: 841,
  title: "Дюна",
  original_title: "Dune",
  original_language: "en",
  genre_ids: [878, 12],
  release_date: "1984-12-14",
  poster_path: "/dune1984.jpg",
  overview: "Экранизация Дэвида Линча.",
};
const SPIRITED = {
  id: 129,
  title: "Унесённые призраками",
  original_title: "千と千尋の神隠し",
  original_language: "ja",
  genre_ids: [16, 10751, 14],
  release_date: "2001-07-20",
  poster_path: "/spirited.jpg",
  overview: "Десятилетняя Тихиро попадает в мир духов.",
};
const BLADE_2049 = {
  id: 335984,
  title: "Бегущий по лезвию 2049",
  original_title: "Blade Runner 2049",
  original_language: "en",
  genre_ids: [878, 18],
  release_date: "2017-10-04",
  poster_path: null,
  overview: "",
};
const WONDER_1984 = {
  id: 464052,
  title: "Чудо-женщина: 1984",
  original_title: "Wonder Woman 1984",
  original_language: "en",
  genre_ids: [14, 28],
  release_date: "2020-12-16",
  poster_path: "/ww84.jpg",
  overview: "",
};
const TV = [
  {
    id: 1396,
    name: "Во все тяжкие",
    original_name: "Breaking Bad",
    original_language: "en",
    genre_ids: [18, 80],
    first_air_date: "2008-01-20",
    poster_path: "/bb.jpg",
    overview: "Учитель химии.",
  },
  {
    id: 246,
    name: "Аватар: Легенда об Аанге",
    original_name: "Avatar: The Last Airbender",
    original_language: "en",
    genre_ids: [16, 10759],
    first_air_date: "2005-02-21",
    poster_path: "/atla.jpg",
    overview: "",
  },
];
export const MOVIES = [DUNE_2021, DUNE_1984, SPIRITED, BLADE_2049, WONDER_1984];
export const SERIES = TV;

export const MOVIE_DETAILS: Record<string, unknown> = {
  "438631": {
    ...DUNE_2021,
    genres: [
      { id: 878, name: "фантастика" },
      { id: 12, name: "приключения" },
    ],
    runtime: 155,
    vote_average: 7.8,
    vote_count: 12000,
    production_companies: [{ id: 923, name: "Legendary Pictures" }],
    credits: {
      cast: [
        { id: 1190668, name: "Тимоти Шаламе", character: "Paul Atreides" },
        { id: 933238, name: "Ребекка Фергюсон", character: "Lady Jessica" },
      ],
      crew: [
        { id: 137427, name: "Дени Вильнёв", job: "Director" },
        { id: 137427, name: "Дени Вильнёв", job: "Screenplay" },
        { id: 947, name: "Ханс Циммер", job: "Original Music Composer" },
        { id: 5, name: "Кто-то", job: "Gaffer" },
      ],
    },
    alternative_titles: {
      titles: [
        { iso_3166_1: "US", title: "Dune: Part One" },
        { iso_3166_1: "FR", title: "Dune - Première partie" },
      ],
    },
    translations: {
      translations: [{ iso_639_1: "en", data: { title: "Dune", overview: "Paul Atreides travels to Arrakis." } }],
    },
  },
  "841": {
    ...DUNE_1984,
    genres: [{ id: 878, name: "фантастика" }],
    runtime: 137,
    vote_average: 6.2,
    vote_count: 3000,
    credits: {
      cast: [{ id: 6677, name: "Кайл Маклоклен", character: "Paul Atreides" }],
      crew: [{ id: 5602, name: "Дэвид Линч", job: "Director" }],
    },
    alternative_titles: { titles: [] },
    translations: { translations: [] },
  },
  "129": {
    ...SPIRITED,
    genres: [
      { id: 16, name: "мультфильм" },
      { id: 14, name: "фэнтези" },
    ],
    runtime: 125,
    vote_average: 8.5,
    vote_count: 16000,
    production_companies: [{ id: 10342, name: "Studio Ghibli" }],
    credits: {
      cast: [{ id: 19587, name: "Руми Хиираги", character: "Chihiro Ogino (voice)" }],
      crew: [{ id: 608, name: "Хаяо Миядзаки", job: "Director" }],
    },
    alternative_titles: { titles: [{ iso_3166_1: "JP", title: "Sen to Chihiro no Kamikakushi" }] },
    translations: {
      translations: [{ iso_639_1: "en", data: { title: "Spirited Away", overview: "A girl in a spirit world." } }],
    },
  },
  "335984": {
    ...BLADE_2049,
    genres: [{ id: 878, name: "фантастика" }],
    vote_average: 0,
    vote_count: 0,
    credits: {},
    alternative_titles: { titles: [] },
    translations: {
      translations: [{ iso_639_1: "en", data: { title: "", overview: "A young blade runner uncovers a secret." } }],
    },
  },
};
export const TV_DETAILS: Record<string, unknown> = {
  "1396": {
    ...TV[0],
    genres: [
      { id: 18, name: "драма" },
      { id: 80, name: "криминал" },
    ],
    number_of_seasons: 5,
    number_of_episodes: 62,
    vote_average: 8.9,
    vote_count: 14000,
    created_by: [{ id: 66633, name: "Винс Гиллиган" }],
    aggregate_credits: {
      cast: [{ id: 17419, name: "Брайан Крэнстон", roles: [{ character: "Walter White" }] }],
      crew: [],
    },
    alternative_titles: { results: [] },
    translations: { translations: [] },
  },
};

export const GAMES = [
  {
    id: 1942,
    name: "The Witcher 3: Wild Hunt",
    url: "https://www.igdb.com/games/the-witcher-3-wild-hunt",
    summary: "An open world RPG.",
    first_release_date: 1431993600,
    game_type: 0,
    cover: { image_id: "co1wyy" },
    alternative_names: [{ name: "Ведьмак 3: Дикая Охота" }, { name: "TW3" }],
    genres: [{ name: "Role-playing (RPG)" }, { name: "Adventure" }],
    involved_companies: [
      { company: { name: "CD PROJEKT RED" }, developer: true, publisher: true },
      { company: { name: "Bandai Namco" }, developer: false, publisher: true },
    ],
    aggregated_rating: 91.6666,
    aggregated_rating_count: 18,
    rating: 93.4,
    rating_count: 5000,
  },
  {
    id: 13166,
    name: "The Witcher 3: Wild Hunt - Blood and Wine",
    url: "https://www.igdb.com/games/blood-and-wine",
    summary: "Expansion.",
    first_release_date: 1464652800,
    game_type: 2,
    alternative_names: [],
    genres: [{ name: "Role-playing (RPG)" }],
    involved_companies: [],
    aggregated_rating: 95,
    aggregated_rating_count: 2,
  },
];

export const BOOKS = [
  // Как в настоящем ответе: дубль с одним изданием стоит выше канонического произведения,
  // а русское название есть только у издания.
  {
    key: "/works/OL34942623W",
    title: "Пикник на обочине",
    author_name: ["Arkadi Strugatski"],
    first_publish_year: 2020,
    edition_count: 1,
  },
  {
    key: "/works/OL7967812W",
    title: "Roadside Picnic",
    author_name: ["Аркадий Стругацкий"],
    author_key: ["OL1"],
    first_publish_year: 1972,
    edition_count: 22,
    editions: { docs: [{ title: "Пикник на обочине", cover_i: 15232311 }] },
  },
  {
    key: "/works/OL893415W",
    title: "Dune",
    alternative_title: ["Дюна", "Dune (Dune Chronicles, #1)"],
    author_name: ["Frank Herbert"],
    author_key: ["OL79034A"],
    first_publish_year: 1965,
    cover_i: 11481354,
    ratings_average: 4.2857,
    ratings_count: 350,
  },
  {
    key: "/works/OL1168083W",
    title: "Nineteen Eighty-Four",
    alternative_title: ["1984"],
    author_name: ["George Orwell"],
    author_key: ["OL118077A"],
    first_publish_year: 1949,
  },
];
export const BOOK_DETAILS: Record<string, unknown> = {
  OL7967812W: { title: "Roadside Picnic", subjects: ["Science fiction"] },
  OL893415W: {
    title: "Dune",
    description: { value: "Set on the desert planet Arrakis…" },
    subjects: ["Science Fiction", "Dune (Imaginary place)", "Fiction"],
    covers: [11481354],
  },
  OL1168083W: {
    title: "Nineteen Eighty-Four",
    description: "Winston Smith.<script>alert(1)</script>",
    subjects: ["Dystopias", "Totalitarianism"],
  },
};

export const MANGA = [
  {
    record: {
      series_id: 88,
      title: "Berserk",
      url: "https://www.mangaupdates.com/series/88/berserk",
      type: "Manga",
      year: "1989",
      description: "Guts, the <b>Black Swordsman</b>.",
      image: { url: { original: "https://cdn.mangaupdates.com/image/berserk.jpg" } },
    },
    hit_title: "Берсерк",
  },
  {
    record: { series_id: 89, title: "Berserk (Novel)", type: "Novel", year: "2017", image: { url: {} } },
    hit_title: "Berserk (Novel)",
  },
];
export const MANGA_DETAILS: Record<string, unknown> = {
  "88": {
    series_id: 88,
    title: "Berserk",
    url: "https://www.mangaupdates.com/series/88/berserk",
    type: "Manga",
    year: "1989",
    description: "Guts, the <b>Black Swordsman</b>.",
    image: { url: { original: "https://cdn.mangaupdates.com/image/berserk.jpg" } },
    associated: [{ title: "ベルセルク" }, { title: "Берсерк" }],
    genres: [{ genre: "Action" }, { genre: "Seinen" }, { genre: "Horror" }],
    authors: [
      { name: "MIURA Kentaro", author_id: 7, type: "Author" },
      { name: "MIURA Kentaro", author_id: 7, type: "Artist" },
    ],
    publishers: [
      { publisher_name: "Hakusensha", type: "Original" },
      { publisher_name: "Dark Horse", type: "English" },
    ],
    bayesian_rating: 9.21,
    rating_votes: 10500,
  },
};

export const SOUNDTRACKS = {
  "release-groups": [
    {
      id: "b1c2d3e4-0000-4000-8000-000000000001",
      title: "Dune: Original Motion Picture Soundtrack",
      "first-release-date": "2021-09-17",
      "artist-credit": [{ name: "Hans Zimmer" }],
    },
  ],
};
