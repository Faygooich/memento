// Шаг 1: заготовки, которым нужен браузерный рендер, — буквы логотипа, газетная полоса, иконки.
// Запуск: node scripts/art/render.mjs <папка для заготовок>
import { mkdirSync, readFileSync } from "node:fs";
import { chromium } from "@playwright/test";

const out = process.argv[2];
const here = new URL(".", import.meta.url).pathname;
mkdirSync(out, { recursive: true });

const fonts = [
  "old-standard-tt/index.css",
  "old-standard-tt/700.css",
  "old-standard-tt/400-italic.css",
  "oranienbaum/index.css",
  "playfair-display/900.css",
  "special-elite/index.css",
]
  .map((f) => `<link rel="stylesheet" href="file://${here}node_modules/@fontsource/${f}">`)
  .join("");
const poster = `<style>@font-face{font-family:Poster;src:url(file://${here}../../src/assets/memento-poster.woff2)}</style>`;

// «Невский проспект» Н. В. Гоголя, общественное достояние.
const text = `Нет ничего лучше Невского проспекта, по крайней мере в Петербурге; для него он составляет всё. Чем не блестит эта улица — красавица нашей столицы! Я знаю, что ни один из бледных и чиновных её жителей не променяет на все блага Невского проспекта. Не только кто имеет двадцать пять лет от роду, прекрасные усы и удивительно сшитый сюртук, но даже тот, у кого на подбородке выскакивают белые волоса и голова гладка, как серебряное блюдо, и тот в восторге от Невского проспекта. А дамы! О, дамам ещё больше приятен Невский проспект. Да и кому же он не приятен? Едва только взойдёшь на Невский проспект, как уже пахнет одним гуляньем. Хотя бы имел какое-нибудь нужное, необходимое дело, но, взошедши на него, верно, позабудешь о всяком деле. `;
const page = `<body style="margin:0;width:1500px;padding:40px;background:#fff;color:#000;box-sizing:border-box">
  <div style="border-top:6px double;border-bottom:3px solid;font:120px/1 Oranienbaum;text-align:center;padding:14px 0 20px">Вечерний кофе</div>
  <div style="display:flex;justify-content:space-between;font:24px 'Old Standard TT';border-bottom:1px solid;padding:8px 0;margin-bottom:22px"><i>кино</i><i>книги</i><i>игры</i><i>аниме</i><i>манга</i></div>
  <div style="font:900 190px/.86 Poster;text-transform:uppercase;margin-bottom:24px">Помни о<br>каждом<br>впечатлении</div>
  <div lang="ru" style="columns:4;column-gap:26px;column-rule:1px solid;font:23px/1.18 'Old Standard TT';text-align:justify;hyphens:auto">${text.repeat(5)}</div></body>`;

const letters = [
  ["M", "Poster", 400],
  ["e", "Playfair Display", 900],
  ["M", "Old Standard TT", 700],
  ["e", "Special Elite", 400],
  ["n", "Oranienbaum", 400],
  ["t", "Poster", 400],
  ["o", "Poster", 400],
];
const icons = JSON.parse(readFileSync(new URL("icons.json", import.meta.url)));

const browser = await chromium.launch();
async function shot(name, html, width, height) {
  const tab = await browser.newPage({ viewport: { width, height } });
  // Локальные файлы шрифтов доступны только странице с file://-адресом.
  await tab.goto(`file://${here}README.md`);
  await tab.setContent(`<html lang="ru"><head><meta charset="utf-8">${fonts}${poster}</head>${html}</html>`);
  await tab.evaluate(async () => {
    await Promise.all([...document.fonts].map((f) => f.load().catch(() => {})));
    await document.fonts.ready;
  });
  await tab.screenshot({ path: `${out}/${name}.png`, fullPage: height === 100 });
  await tab.close();
}
await shot("news", page, 1500, 100);
for (const [i, [char, family, weight]] of letters.entries())
  await shot(
    `letter-${i}`,
    `<body style="margin:0;display:grid;place-items:center;height:400px;background:#fff;font:${weight} 380px/1 '${family}'">${char}</body>`,
    400,
    400,
  );
const cells = icons.map((name) => {
  const svg = readFileSync(
    new URL(`node_modules/lucide-static/icons/${name.replace("-filled", "")}.svg`, import.meta.url),
    "utf8",
  );
  return `<span style="width:192px;height:192px">${svg
    .replace(/width="24"/, 'width="192"')
    .replace(/height="24"/, 'height="192"')
    .replace(/stroke-width="2"/, `stroke-width="2.4"${name.endsWith("-filled") ? ' fill="#000"' : ""}`)
    .replace(/fill="none"(.*fill="#000")/s, "$1")}</span>`;
});
await shot(
  "icons",
  `<body style="margin:0;background:#fff;display:flex;width:${192 * icons.length}px">${cells.join("")}</body>`,
  192 * icons.length,
  192,
);
await browser.close();
