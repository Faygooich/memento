import { execFileSync } from "node:child_process";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

export interface LocalStack {
  url: string;
  publishableKey: string;
  secretKey: string;
}

/** Адрес и ключи локального стека. Для удалённых проектов тесты не запускаются намеренно. */
export function localStack(): LocalStack {
  const output = execFileSync("npx", ["supabase", "status", "-o", "json"], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "ignore"],
  });
  const status = JSON.parse(output.slice(output.indexOf("{"))) as Record<string, string>;
  const url = status.API_URL!;
  if (!/^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(url))
    throw new Error("Тесты работают только с локальным Supabase");
  return { url, publishableKey: status.PUBLISHABLE_KEY!, secretKey: status.SECRET_KEY! };
}

export interface TestUser {
  id: string;
  email: string;
  password: string;
  client: SupabaseClient;
}

const options = { auth: { persistSession: false, autoRefreshToken: false } };

export const adminClient = (stack: LocalStack) => createClient(stack.url, stack.secretKey, options);
export const anonClient = (stack: LocalStack) => createClient(stack.url, stack.publishableKey, options);

export async function createUser(stack: LocalStack, label: string): Promise<TestUser> {
  const email = `${label}-${crypto.randomUUID()}@example.test`;
  const password = "correct-horse-battery";
  const { data, error } = await adminClient(stack).auth.admin.createUser({ email, password, email_confirm: true });
  if (error) throw error;
  const client = anonClient(stack);
  const { error: signInError } = await client.auth.signInWithPassword({ email, password });
  if (signInError) throw signInError;
  return { id: data.user.id, email, password, client };
}

export async function removeUser(stack: LocalStack, user: TestUser | undefined): Promise<void> {
  if (user) await adminClient(stack).auth.admin.deleteUser(user.id);
}

export async function mockOutage(down: string[]): Promise<void> {
  await fetch("http://127.0.0.1:4010/__control", { method: "POST", body: JSON.stringify({ down }) });
}
