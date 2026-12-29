import { useEffect, useState, useSyncExternalStore } from "react";

export function useDebounced<T>(value: T, delayMs: number): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delayMs);
    return () => clearTimeout(timer);
  }, [value, delayMs]);
  return debounced;
}

export function usePageTitle(title: string) {
  useEffect(() => {
    document.title = title ? `${title} — MeMento` : "MeMento";
  }, [title]);
}

// Настройка этого устройства: синхронизируется между вкладками, переживает перезагрузку.
const listeners = new Set<() => void>();
function subscribe(listener: () => void) {
  listeners.add(listener);
  window.addEventListener("storage", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}
function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function usePreference<T extends string>(
  key: string,
  allowed: readonly T[],
  fallback: T,
): [T, (value: T) => void] {
  const stored = useSyncExternalStore(subscribe, () => read(key));
  const value = allowed.find((item) => item === stored) ?? fallback;
  const set = (next: T) => {
    try {
      localStorage.setItem(key, next);
    } catch {
      /* приватный режим: настройка проживёт до закрытия страницы */
    }
    listeners.forEach((listener) => listener());
  };
  return [value, set];
}
