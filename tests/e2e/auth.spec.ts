import { adminClient, localStack } from "../helpers.ts";
import { expect, items, seed, signIn, test } from "./fixtures.ts";
import { createUser, removeUser } from "../helpers.ts";

const stack = localStack();

test("1. регистрация, выход и вход", async ({ anonymous: page, expectedErrors }) => {
  expectedErrors.push(/status of 400/); // намеренно неверный пароль
  const email = `e2e-signup-${crypto.randomUUID()}@example.test`;
  try {
    await page.goto("/library");
    await expect(page).toHaveURL(/\/login\?next=%2Flibrary$/);
    await page.getByRole("link", { name: "Зарегистрироваться" }).click();
    await page.getByLabel("Имя, если хотите").fill("Ночная смена");
    await page.getByLabel("Почта").fill(email);
    await page.getByLabel("Пароль").fill("correct-horse-battery");
    await page.getByRole("button", { name: "Создать аккаунт" }).click();
    await expect(page.getByRole("heading", { name: "Начните с того, что любите" })).toBeVisible();

    await page.getByRole("link", { name: "Настройки" }).click();
    await expect(page.getByLabel("Имя", { exact: true })).toHaveValue("Ночная смена");
    await page.getByRole("button", { name: "Выйти" }).click();

    await expect(page.getByRole("heading", { name: "Вход" })).toBeVisible();
    await page.getByLabel("Почта").fill(email);
    await page.getByLabel("Пароль").fill("не тот пароль");
    await page.getByRole("button", { name: "Войти" }).click();
    await expect(page.getByRole("alert")).toBeVisible();
    await page.getByLabel("Пароль").fill("correct-horse-battery");
    await page.getByRole("button", { name: "Войти" }).click();
    await expect(page.getByRole("heading", { name: "Настройки" })).toBeVisible();
  } finally {
    const { data } = await adminClient(stack).auth.admin.listUsers({ perPage: 1000 });
    const created = data.users.find((u) => u.email === email);
    if (created) await adminClient(stack).auth.admin.deleteUser(created.id);
  }
});

test("11. второй пользователь не видит библиотеку первого", async ({ anonymous: page, user, browser }) => {
  const [workId] = await seed(user, [{ display_title: "Мой секретный фильм", notes: "личная заметка" }]);
  const { data: collection } = await user.client
    .from("collections")
    .insert({ name: "Личное", collection_type: "manual", sort_config: { by: "position", dir: "asc" } })
    .select("id")
    .single();
  await page.goto("/library");
  await expect(items(page)).toHaveCount(1);

  const other = await createUser(stack, "e2e-other");
  const context = await browser.newContext();
  try {
    const stranger = await context.newPage();
    await signIn(stranger, other);
    await stranger.goto("/library");
    await expect(stranger.getByRole("heading", { name: "Здесь будет ваша библиотека" })).toBeVisible();
    await stranger.goto(`/work/${workId}`);
    await expect(stranger.getByRole("heading", { name: "Такого произведения нет" })).toBeVisible();
    await stranger.goto(`/collections/${collection!.id}`);
    await expect(stranger.getByRole("heading", { name: "Такой коллекции нет" })).toBeVisible();
    await expect(stranger.getByText("Мой секретный фильм")).toHaveCount(0);
  } finally {
    await context.close();
    await removeUser(stack, other);
  }
});

test("удаление аккаунта требует подтверждения и стирает его", async ({ anonymous: page, user, expectedErrors }) => {
  expectedErrors.push(/status of 403/); // выход из уже удалённого аккаунта
  await seed(user, [{ display_title: "Прощай" }]);
  await page.goto("/settings");
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Скачать библиотеку" }).click();
  expect((await download).suggestedFilename()).toMatch(/^memento-.*\.json$/);

  await page.getByRole("button", { name: "Удалить аккаунт" }).click();
  const dialog = page.getByRole("alertdialog");
  await expect(dialog.getByRole("button", { name: "Удалить аккаунт" })).toBeDisabled();
  await dialog.getByRole("textbox").fill("удалить");
  // Сессия в хранилище подставляется при каждой загрузке, поэтому проверяем базу, а не повторный вход.
  await dialog.getByRole("button", { name: "Удалить аккаунт" }).click();
  await expect(page.getByRole("heading", { name: "Вход" })).toBeVisible();
  const { error } = await adminClient(stack).auth.admin.getUserById(user.id);
  expect(error?.status).toBe(404);
});
