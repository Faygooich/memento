// Скачивает снимки из Open Images, из которых сделаны вырезки.
// Запуск: node scripts/art/photos.mjs <папка photos>
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";

const out = process.argv[2];
const objects = JSON.parse(readFileSync(new URL("objects.json", import.meta.url)));
const files = {
  "cat.jpg": "validation/05ac515445e2b12f.jpg",
  "cat-asleep.jpg": "test/22f3edfa092f010e.jpg",
  ...Object.fromEntries(Object.entries(objects).map(([name, { file }]) => [`icons/${name}.jpg`, file])),
};
mkdirSync(`${out}/icons`, { recursive: true });
await Promise.all(
  Object.entries(files).map(async ([name, file]) => {
    const response = await fetch(`https://s3.amazonaws.com/open-images-dataset/${file}`);
    if (!response.ok) throw new Error(`${file}: ${response.status}`);
    writeFileSync(`${out}/${name}`, Buffer.from(await response.arrayBuffer()));
  }),
);
console.log(`Скачано: ${Object.keys(files).length}`);
