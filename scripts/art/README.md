# Графика MeMento

Готовые файлы лежат в `src/assets/art`, `src/assets/memento-poster.woff2` и `public/favicon.png`. Для работы над приложением эта папка не нужна: она для тех, кто хочет изменить коллажи.

## Источники

| Снимок | Автор | Права |
|---|---|---|
| `coffee.png` | Rachel Michetti, Pikolo Espresso Bar | CC0 |
| `cat.jpg` | [Screaming Bertha, «cat face on»](https://www.flickr.com/photos/46785529@N00/422908475) | [CC BY 2.0](https://creativecommons.org/licenses/by/2.0/) |
| `cat-asleep.jpg` | [baronsquirrel, «Festas sleeping»](https://www.flickr.com/photos/baronsquirrel/99257755) | [CC BY 2.0](https://creativecommons.org/licenses/by/2.0/) |
| `icons/*.jpg` | 13 снимков, авторы перечислены в `objects.json` | [CC BY 2.0](https://creativecommons.org/licenses/by/2.0/) |
| `rocket.jpg` | SpaceX | общественное достояние |
| `hubble_deep_field.jpg` | NASA, телескоп «Хаббл» | общественное достояние |

Коты и предметы для значков — из [Open Images](https://storage.googleapis.com/openimages/web/index.html), их скачивает `photos.mjs`. Лицензия требует указывать авторов, поэтому список есть и в приложении, внизу «Настроек» (`src/domain/credits.ts`); его полноту проверяет `tests/unit/credits.test.ts`. Контуры предметов записаны в `objects.json`.

Остальные снимки из набора [scikit-image 0.25.2](https://github.com/scikit-image/scikit-image/tree/v0.25.2/skimage/data); права указаны в его `_fetchers.py`. Газетный текст — Гоголь, «Невский проспект». Бумага, края и кофейные кольца сгенерированы. Формы иконок — [Lucide](https://lucide.dev), ISC. Шрифты газеты — OFL и Apache 2.0, в приложение не входят.

Плакатный шрифт сделан из [Sofia Sans Extra Condensed](https://github.com/lettersoup/Sofia-Sans) (OFL). Лицензия рядом с файлом: `src/assets/memento-poster.LICENSE.txt`. Имя изменено, как требует OFL для правленых версий.

## Пересборка

Скачайте снимки кофе, ракеты и телескопа в папку `photos`, остальное возьмёт скрипт:

```bash
node scripts/art/photos.mjs photos
```

Понадобятся Python с `numpy scipy opencv-python-headless pillow fonttools brotli` и Chromium из Playwright.

```bash
npm install --prefix scripts/art
```

```bash
node scripts/art/render.mjs .cache/art
```

```bash
python scripts/art/build.py .cache/art photos src/assets/art
```

Порядок оттисков задаёт `icons.json`, порядок вырезок — `cutouts.json` (его пишет сама сборка); оба читает `src/components/icons.tsx`. Чтобы пересобрать шрифт, возьмите переменный TTF Sofia Sans Extra Condensed:

```bash
python scripts/art/font.py SofiaSansExtraCondensed.ttf 900 src/assets/memento-poster.woff2
```
