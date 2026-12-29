import type { SourceStatus } from "./types.ts";

export class ProviderError extends Error {
  readonly status: Exclude<SourceStatus, "ok">;
  constructor(status: Exclude<SourceStatus, "ok">, message: string) {
    super(message);
    this.name = "ProviderError";
    this.status = status;
  }
}

interface RequestOptions {
  fetch: typeof fetch;
  method?: "GET" | "POST";
  headers?: Record<string, string>;
  body?: string;
  timeoutMs?: number;
  /** Сколько раз повторить при сетевой ошибке или 5xx. 429 не повторяем никогда. */
  retries?: number;
  retryDelayMs?: number;
}

/** Запрос JSON с тайм-аутом. В тексте ошибок нет адреса: в нём может быть ключ. */
export async function requestJson(url: string, options: RequestOptions): Promise<unknown> {
  const { retries = 1, retryDelayMs = 300, timeoutMs = 7000 } = options;
  for (let attempt = 0; ; attempt++) {
    try {
      return await requestOnce(url, options, timeoutMs);
    } catch (error) {
      const retryable = error instanceof ProviderError && error.status === "unavailable";
      if (!retryable || attempt >= retries) throw error;
      await new Promise((resolve) => setTimeout(resolve, retryDelayMs * (attempt + 1)));
    }
  }
}

async function requestOnce(url: string, options: RequestOptions, timeoutMs: number): Promise<unknown> {
  let response: Response;
  let text: string;
  try {
    response = await options.fetch(url, {
      method: options.method ?? "GET",
      headers: { Accept: "application/json", ...options.headers },
      body: options.body,
      signal: AbortSignal.timeout(timeoutMs),
    });
    text = await response.text();
  } catch (error) {
    if (error instanceof DOMException && (error.name === "TimeoutError" || error.name === "AbortError")) {
      throw new ProviderError("timeout", `no response in ${timeoutMs} ms`);
    }
    throw new ProviderError("unavailable", "network error");
  }
  if (response.status === 429) throw new ProviderError("rate_limited", "HTTP 429");
  if (response.status === 404) throw new ProviderError("not_found", "HTTP 404");
  if (response.status === 401 || response.status === 403) {
    throw new ProviderError("not_configured", `HTTP ${response.status}: key rejected`);
  }
  if (response.status >= 500) throw new ProviderError("unavailable", `HTTP ${response.status}`);
  if (!response.ok) throw new ProviderError("bad_response", `HTTP ${response.status}`);
  try {
    return JSON.parse(text);
  } catch {
    throw new ProviderError("bad_response", "invalid JSON");
  }
}

// Ответы чужих API не типизированы: достаём поля безопасно, без приведения типов.
export type Json = Record<string, unknown>;

export function obj(value: unknown): Json {
  return typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Json) : {};
}
export function list(value: unknown): Json[] {
  return Array.isArray(value) ? value.map(obj) : [];
}
export function strings(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
}
export function str(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}
export function num(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}
export function id(value: unknown): string | null {
  return typeof value === "string" || typeof value === "number" ? String(value) : null;
}

export function requireEnv(env: (key: string) => string | undefined, key: string): string {
  const value = env(key);
  if (!value) throw new ProviderError("not_configured", `${key} is not set`);
  return value;
}

/** Не даёт внешнему идентификатору изменить путь запроса. */
export function assertId(externalId: string, pattern: RegExp): void {
  if (!pattern.test(externalId)) throw new ProviderError("not_found", "malformed external id");
}

export const DEFAULT_USER_AGENT = "MeMento/1.0 (personal media library)";
