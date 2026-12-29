import { spawn } from "node:child_process";
import { createUser, localStack, mockOutage, removeUser } from "./helpers.ts";

const MOCK = "http://127.0.0.1:4010/__control";
const mockIsUp = () =>
  fetch(MOCK).then(
    (response) => response.ok,
    () => false,
  );

// Своя группа процессов: CLI Supabase — обёртка над другим процессом, и сигнал должен дойти до обоих.
const run = (command: string, args: string[]) => spawn(command, args, { stdio: "ignore", detached: true });

async function until(ready: () => Promise<boolean>, seconds: number, problem: string) {
  for (const deadline = Date.now() + seconds * 1000; !(await ready());) {
    if (Date.now() > deadline) throw new Error(problem);
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
}

/**
 * Поднимает тестовый сервер каталогов и настроенную на него Edge Function.
 * Уже запущенные (`npm run test:services`) использует повторно. Возвращает функцию остановки.
 */
export default async function startServices(): Promise<() => Promise<void>> {
  const stack = localStack();
  const children = (await mockIsUp())
    ? []
    : [
        run("node", ["tests/mock/server.ts"]),
        run("node_modules/.bin/supabase", ["functions", "serve", "--env-file", "tests/mock/functions.env"]),
      ];
  const functionResponds = () =>
    fetch(`${stack.url}/functions/v1/catalog`, { signal: AbortSignal.timeout(2000) }).then(
      (response) => response.status < 500,
      () => false,
    );
  const stop = async () => {
    const exits = children.map((child) => new Promise((resolve) => child.once("exit", resolve)));
    children.forEach((child) => child.pid && process.kill(-child.pid, "SIGTERM"));
    await Promise.all(exits);
    // Контейнер функции удаляется чуть позже процесса. Не дождаться — значит снести функцию следующего запуска.
    if (children.length) await until(async () => !(await functionResponds()), 15, "Edge Function не остановилась.");
  };

  let user;
  try {
    await until(mockIsUp, 10, "Тестовый сервер каталогов не запустился: порт 4010 занят?");
    await mockOutage([]);
    user = await createUser(stack, "services");
    const { client } = user;
    // До готовности отвечает прежняя функция с другими настройками, поэтому ждём именно тестовый режим.
    await until(
      async () =>
        (await client.functions.invoke("catalog", { body: { action: "providers" }, timeout: 3000 })).data?.test_mode ===
        true,
      45,
      "Edge Function не отвечает в тестовом режиме. Остановите `npm run functions`, если он запущен, и повторите.",
    );
  } catch (error) {
    await stop().catch(() => {});
    throw error;
  } finally {
    await removeUser(stack, user);
  }
  return stop;
}

if (import.meta.main) {
  const stop = await startServices();
  console.log("Тестовые каталоги и функция готовы. Ctrl+C — остановить.");
  for (const signal of ["SIGINT", "SIGTERM"] as const) process.once(signal, () => void stop());
}
