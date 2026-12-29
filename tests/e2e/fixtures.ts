import { expect, test as base, type Locator, type Page } from "@playwright/test";
import { createUser, localStack, removeUser, type TestUser } from "../helpers.ts";

const stack = localStack();
const COVERS = /image\.tmdb\.org|covers\.openlibrary\.org|images\.igdb\.com|cdn\.mangaupdates\.com/;
const COVER = `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="300"><rect width="200" height="300" fill="#54402c"/></svg>`;

/** Страница, на которой уже вошёл пользователь: вход через форму проверяется отдельно. */
export async function signIn(page: Page, user: TestUser) {
  const { data } = await user.client.auth.getSession();
  await page.addInitScript(
    ([key, session]) => localStorage.setItem(key!, session!),
    [`sb-${new URL(stack.url).hostname.split(".")[0]}-auth-token`, JSON.stringify(data.session)],
  );
}

interface Fixtures {
  user: TestUser;
  /** Ошибки консоли, которые тест ждёт сам: браузер пишет в консоль каждый неуспешный ответ сервера. */
  expectedErrors: RegExp[];
  anonymous: Page;
}

export const test = base.extend<Fixtures>({
  expectedErrors: [async ({}, use) => use([]), { scope: "test" }],
  anonymous: async ({ page, expectedErrors }, use) => {
    const problems: string[] = [];
    page.on("console", (m) => ["error", "warning"].includes(m.type()) && problems.push(m.text()));
    page.on("pageerror", (e) => problems.push(e.message));
    await page.route(COVERS, (route) => route.fulfill({ contentType: "image/svg+xml", body: COVER }));
    await use(page);
    expect(problems.filter((text) => !expectedErrors.some((e) => e.test(text)))).toEqual([]);
  },
  user: async ({ anonymous }, use) => {
    const user = await createUser(stack, "e2e");
    await signIn(anonymous, user);
    await use(user);
    await removeUser(stack, user);
  },
});
export { expect };

/** Готовые записи для сценариев, которые проверяют не добавление. */
export async function seed(user: TestUser, works: Record<string, unknown>[]): Promise<string[]> {
  const ids: string[] = [];
  for (const work of works) {
    const { data, error } = await user.client.rpc("save_work", { p: { media_type: "movie", ...work } });
    if (error) throw error;
    ids.push(data.work_id);
  }
  return ids;
}

export async function setRating(page: Page, trigger: Locator, value: string) {
  await trigger.click();
  await page
    .getByRole("dialog", { name: /^Оценка/ })
    .getByRole("button", { name: value, exact: true })
    .click();
}

export const items = (page: Page, list = "Произведения") =>
  page.getByRole("list", { name: list }).locator("> li:not([data-add])");
export const card = (page: Page, title: string, list?: string) =>
  items(page, list).filter({ has: page.getByRole("link", { name: title }) });
