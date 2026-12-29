import { createClient } from "@supabase/supabase-js";

const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;

/** Адрес сайта вместе с папкой, в которой он живёт: сюда ведут ссылки из писем. */
export const siteUrl = new URL(import.meta.env.BASE_URL, window.location.origin).href;

export const isConfigured = Boolean(url && key);

// Без настроек приложение показывает инструкцию (App.tsx) и к клиенту не обращается.
export const supabase = createClient(url || "http://localhost", key || "missing");
