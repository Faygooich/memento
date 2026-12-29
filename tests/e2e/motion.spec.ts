import type { Page } from "@playwright/test";
import { expect, items, seed, test } from "./fixtures.ts";

const WORKS = [
  { display_title: "Солярис", personal_rating: 7 },
  { display_title: "Сталкер", personal_rating: 9 },
  { display_title: "Зеркало", personal_rating: 8 },
];

interface Log {
  transitions: string[];
  moves: string[];
}
const log = (page: Page) => page.evaluate(() => (window as unknown as { motion: Log }).motion);

/** Записывает переходы между страницами и анимации карточек: сами они слишком коротки, чтобы ловить их снаружи. */
const record = (page: Page) =>
  page.addInitScript(() => {
    const motion: Log = { transitions: [], moves: [] };
    Object.assign(window, { motion });
    const start = document.startViewTransition.bind(document);
    document.startViewTransition = (update) => {
      const transition = start(update);
      transition.ready.then(
        async () => {
          const began = performance.now();
          const names = document.getAnimations().map((a) => (a.effect as KeyframeEffect).pseudoElement);
          const flight = names.includes("::view-transition-group(cover)") ? "с обложкой" : "без обложки";
          // Браузер молча обрывает перелёт, если обложку заменить другим элементом, пока он идёт.
          await transition.finished;
          motion.transitions.push(performance.now() - began > 300 ? flight : `${flight}, оборван`);
        },
        (error: Error) => motion.transitions.push(`отменён: ${error.message}`),
      );
      return transition;
    };
    const animate = Element.prototype.animate;
    Element.prototype.animate = function (frames, options) {
      const first = (frames as Keyframe[])[0]!;
      if (this.tagName === "LI") motion.moves.push("opacity" in first ? "легла" : "переехала");
      return animate.call(this, frames, options);
    };
  });

test("движение: обложка перелетает туда и обратно, карточки переезжают при сортировке", async ({
  anonymous: page,
  user,
}) => {
  await seed(user, WORKS);
  await record(page);
  await page.goto("/library");
  await expect(items(page)).toHaveCount(3);
  await expect.poll(() => log(page)).toEqual({ transitions: [], moves: ["легла", "легла", "легла"] });

  await page.getByLabel("Сортировка").selectOption("rating");
  await expect(items(page).first()).toContainText("Сталкер");
  await expect.poll(async () => (await log(page)).moves.slice(3)).toContain("переехала");
  expect((await log(page)).moves.slice(3)).not.toContain("легла");

  await page.getByRole("link", { name: /Сталкер/ }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Сталкер" })).toBeVisible();
  await expect.poll(async () => (await log(page)).transitions).toEqual(["с обложкой"]);
  await page.goBack();
  await expect(items(page)).toHaveCount(3);
  await expect.poll(async () => (await log(page)).transitions).toEqual(["с обложкой", "с обложкой"]);
  // Карточка, в которую возвращается обложка, стоит на месте; ложатся только две соседние.
  expect((await log(page)).moves.slice(-3).filter((m) => m === "легла")).toHaveLength(2);

  await page.getByRole("banner").getByRole("link", { name: "Статистика" }).click();
  await expect(page).toHaveURL(/stats/);
  await expect.poll(async () => (await log(page)).transitions.at(-1)).toBe("без обложки");
});

test("движение: диалог уходит целиком и возвращает фокус туда, откуда открыт", async ({ anonymous: page, user }) => {
  const [id] = await seed(user, WORKS);
  await page.goto(`/work/${id}`);
  const dialog = page.getByRole("dialog");
  const button = page.getByRole("button", { name: "В коллекции" });
  await button.click();
  await expect(dialog).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(button).toBeFocused();

  const menu = page.getByRole("button", { name: /^Действия/ }).first();
  await menu.click();
  await page.getByRole("menuitem", { name: /^Удалить/ }).click();
  const confirm = page.getByRole("alertdialog");
  await expect(confirm).toBeVisible();
  // Меню успело исчезнуть, пока диалог открыт, и не должно утащить фокус из него.
  await expect(page.getByRole("menu")).toHaveCount(0);
  await expect(confirm.locator(":focus")).toHaveCount(1);
  await page.keyboard.press("Escape");
  await expect(confirm).toHaveCount(0);
  await expect(menu).toBeFocused();
  await expect(page.locator("body")).not.toHaveCSS("pointer-events", "none");
});

test("движение: настройка «меньше движения» выключает его", async ({ anonymous: page, user }) => {
  await seed(user, WORKS);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await record(page);
  await page.goto("/library");
  await expect(items(page)).toHaveCount(3);
  await page.getByLabel("Сортировка").selectOption("rating");
  await expect(items(page).first()).toContainText("Сталкер");
  await page.getByRole("link", { name: /Сталкер/ }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Сталкер" })).toBeVisible();
  expect((await log(page)).moves).toEqual([]);
  const longest = await page.evaluate(() =>
    Math.max(0, ...document.getAnimations().map((a) => Number(a.effect!.getComputedTiming().endTime))),
  );
  expect(longest).toBeLessThan(1);
});
