import { useSyncExternalStore } from "react";

/** Есть только в Chrome, Edge и других браузерах на Chromium, поэтому в типах DOM его нет. */
interface InstallEvent extends Event {
  prompt(): Promise<{ outcome: "accepted" | "dismissed" }>;
}

type State = "ready" | "installed" | "manual";

const standalone = window.matchMedia?.("(display-mode: standalone)");
let offer: InstallEvent | null = null;
let installed = false;
const listeners = new Set<() => void>();
const changed = () => listeners.forEach((listener) => listener());

// Браузер предлагает установку один раз, вскоре после загрузки, — ловим сразу, а не при открытии «Настроек».
window.addEventListener("beforeinstallprompt", (event) => {
  event.preventDefault();
  offer = event as InstallEvent;
  changed();
});
window.addEventListener("appinstalled", () => {
  offer = null;
  installed = true;
  changed();
});

function subscribe(listener: () => void) {
  listeners.add(listener);
  standalone?.addEventListener("change", listener);
  return () => {
    listeners.delete(listener);
    standalone?.removeEventListener("change", listener);
  };
}

function current(): State {
  if (installed || standalone?.matches || ("standalone" in navigator && navigator.standalone)) return "installed";
  return offer ? "ready" : "manual";
}

/** Можно ли поставить сайт как приложение. `prompt` открывает окно браузера и годится на один раз. */
export function useInstall() {
  const state = useSyncExternalStore(subscribe, current);
  const prompt = async () => {
    const event = offer;
    offer = null;
    await event?.prompt();
    changed();
  };
  return { state, prompt };
}
