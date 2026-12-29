/** Адрес для возврата после входа: только путь внутри приложения, иначе ссылку можно подделать. */
export function safeNext(value: string | null): string {
  return value && /^\/(?![/\\])/.test(value) ? value : "/";
}
