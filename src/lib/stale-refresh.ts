import { useEffect } from "react";
import { applyMetadata, getStaleSources } from "@/api/library";
import { getMetadata } from "@/api/catalog";
import { queryClient } from "@/api/queries";

/** Условия TMDB запрещают хранить их данные дольше 6 месяцев; обновляем с запасом. */
export const STALE_AFTER_DAYS = 150;
const PER_SESSION = 10;
let started = false;

/**
 * Раз за запуск обновляет в фоне до 10 самых старых записей. Личные данные и исправленные
 * поля не затрагиваются. Ошибки не показываем: пользователь ничего не запускал, а следующая
 * сессия попробует снова.
 */
async function refreshStale(): Promise<void> {
  const threshold = new Date(Date.now() - STALE_AFTER_DAYS * 86_400_000);
  const rows = await getStaleSources(threshold, PER_SESSION);
  let updated = 0;
  for (const row of rows) {
    try {
      await applyMetadata(row.work_id, await getMetadata(row.provider, row.external_id));
      updated++;
    } catch {
      continue;
    }
  }
  if (updated) await queryClient.invalidateQueries({ queryKey: ["library"] });
}

export function useStaleRefresh(): void {
  useEffect(() => {
    if (started) return;
    started = true;
    refreshStale().catch((error) =>
      console.warn("Фоновое обновление не удалось:", error instanceof Error ? error.message : "неизвестно"),
    );
  }, []);
}
