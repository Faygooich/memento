import { FunctionsFetchError, FunctionsHttpError } from "@supabase/supabase-js";

/** Ошибка с кодом, по которому выбирается понятное сообщение. */
export class AppError extends Error {
  readonly code: string;
  constructor(code: string) {
    super(code);
    this.name = "AppError";
    this.code = code;
  }
}

const MESSAGES: Record<string, string> = {
  network: "Нет связи с сервером. Проверьте интернет и попробуйте ещё раз.",
  not_authenticated: "Сессия истекла. Войдите заново.",
  already_in_library: "Это произведение уже есть в библиотеке отдельной записью.",
  work_not_found: "Произведение не найдено. Возможно, его удалили.",
  collection_not_found: "Коллекция не найдена. Возможно, её удалили.",
  invalid_rules: "Правила коллекции заполнены неверно.",
  share_not_found: "Вас на этом произведении больше нет.",
  friend_not_found: "У вас больше нет ничего общего. Пришлите ссылку.",
  invite_not_found: "Приглашение больше не действует. Попросите новую ссылку.",
  title_full: "На этом произведении уже восемь человек, больше не помещается.",
  color_taken: "Этот цвет уже занят. Выберите другой.",
  identity_required: "Укажите имя и цвет.",
  collection_share_not_found: "Вас в этой коллекции среди друзей больше нет.",
  collection_full: "В этой коллекции уже восемь человек, больше не помещается.",
  collection_empty: "В коллекции пока ничего нет. Добавьте произведения и зовите друзей.",
  collection_too_big: "За раз можно поделиться двумястами произведениями. Разложите коллекцию на несколько.",
  only_head: "Это может только тот, кто здесь дольше всех.",
  too_many_requests: "Слишком много запросов подряд. Подождите минуту.",
  source_not_configured: "Источник не настроен или его ключ больше не действует.",
  source_rate_limited: "Источник просит подождать. Попробуйте через минуту.",
  source_timeout: "Источник не ответил вовремя. Попробуйте ещё раз.",
  source_unavailable: "Источник сейчас недоступен. Попробуйте позже.",
  source_bad_response: "Источник прислал непонятный ответ. Попробуйте позже.",
  source_not_found: "В источнике больше нет этой записи.",
  "23505": "Такая запись уже есть.",
  "23514": "Сервер отклонил данные: значение вне допустимых границ.",
  "42501": "Нет доступа.",
  invalid_credentials: "Неверная почта или пароль.",
  user_already_exists: "Аккаунт с такой почтой уже есть. Войдите.",
  email_exists: "Аккаунт с такой почтой уже есть. Войдите.",
  weak_password: "Слишком простой пароль. Нужно не меньше 8 символов.",
  email_not_confirmed: "Почта не подтверждена. Откройте ссылку из письма.",
  email_address_invalid: "Такой адрес почты не подходит.",
  signup_disabled: "Регистрация закрыта.",
  same_password: "Новый пароль совпадает со старым.",
  over_request_rate_limit: "Слишком много попыток. Подождите несколько минут.",
  over_email_send_rate_limit: "Письма отправляются слишком часто. Подождите несколько минут.",
};

const FALLBACK = "Не получилось. Попробуйте ещё раз.";

export function errorMessage(error: unknown): string {
  if (error instanceof AppError) return MESSAGES[error.code] ?? FALLBACK;
  if (typeof error === "object" && error !== null) {
    const { message, code } = error as { message?: unknown; code?: unknown };
    if (typeof message === "string" && MESSAGES[message]) return MESSAGES[message];
    if (typeof code === "string" && MESSAGES[code]) return MESSAGES[code];
    if (typeof message === "string" && /failed to fetch|networkerror|load failed/i.test(message))
      return MESSAGES.network!;
  }
  return FALLBACK;
}

/** Ответ функции catalog → AppError с её кодом. */
export async function fromFunctionError(error: unknown): Promise<AppError> {
  if (error instanceof FunctionsHttpError) {
    const body = await (error.context as Response).json().catch(() => null);
    const code = typeof body?.error === "string" ? body.error : "unknown";
    return new AppError(code);
  }
  return new AppError(error instanceof FunctionsFetchError ? "network" : "unknown");
}
