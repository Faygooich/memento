/** Адрес для возврата после входа: только путь внутри приложения, иначе ссылку можно подделать. */
export function safeNext(value: string | null): string {
  return value && /^\/(?![/\\])/.test(value) ? value : "/";
}

/** Хвост ссылки между входом и регистрацией, чтобы не потерять, куда человек шёл. */
export function nextQuery(value: string | null): string {
  const next = safeNext(value);
  return next === "/" ? "" : `?${new URLSearchParams({ next })}`;
}
