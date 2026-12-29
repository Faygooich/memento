import { z } from "zod";
import { supabase } from "@/lib/supabase";
import { AppError } from "@/lib/errors";
import {
  collection,
  facets,
  libraryPage,
  similarWork,
  stats,
  work,
  type Metadata,
  type SortConfig,
  type WorkRating,
} from "@/domain/schemas";
import { toSearchArgs, type LibraryFilters } from "@/domain/filters";
import { personalRating } from "@/domain/rating";
import { smartRules, type SmartRules } from "@/domain/rules";
import type { MediaType, Status } from "@/domain/media";
import type { Color } from "@/domain/people";
import type { WorkFormResult } from "@/domain/work-form";

/** Вызов SQL-функции с проверкой формата ответа. */
export async function rpc<T extends z.ZodType>(
  name: string,
  args: Record<string, unknown>,
  schema: T,
): Promise<z.infer<T>> {
  const { data, error } = await supabase.rpc(name, args);
  if (error) throw error;
  return schema.parse(data);
}
const nothing = z.unknown();

export const searchLibrary = (args: Record<string, unknown>) => rpc("search_library", args, libraryPage);
export const getLibrary = (filters: LibraryFilters) => searchLibrary(toSearchArgs(filters));
export const getFacets = () => rpc("library_facets", {}, facets);
export const getStats = () =>
  rpc("library_stats", { p_timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC" }, stats);
export const findSimilar = (title: string, mediaType: MediaType) =>
  rpc("find_similar", { p_title: title, p_media_type: mediaType }, z.array(similarWork));

export async function getWork(id: string) {
  // Мусор в адресе — это «не найдено», а не ошибка сервера.
  if (!z.uuid().safeParse(id).success) throw new AppError("work_not_found");
  const result = await rpc("get_work", { p_work_id: id }, work.nullable());
  if (!result) throw new AppError("work_not_found");
  return result;
}

export interface PersonalValues {
  status: Status;
  personal_rating: number | null;
  notes: string;
  collection_ids: string[];
}

export interface NewWork {
  /** Создаётся один раз на форму: повторная отправка не создаст вторую запись. */
  id: string;
  fields: WorkFormResult;
  source: Pick<Metadata, "external" | "ratings" | "metadata"> | null;
  lockedFields: string[];
  personal: PersonalValues;
}

export const saveWork = ({ id, fields, source, lockedFields, personal }: NewWork) =>
  rpc(
    "save_work",
    { p: { id, ...fields, ...source, locked_fields: lockedFields, ...personal } },
    z.object({ work_id: z.string(), created: z.boolean() }),
  );

export const updateWork = (id: string, patch: Partial<WorkFormResult>) =>
  rpc("update_work", { p_work_id: id, p_patch: patch }, nothing);
export const applyMetadata = (id: string, metadata: Metadata, relink = false) =>
  rpc("apply_metadata", { p_work_id: id, p: metadata, p_relink: relink }, nothing);

export async function deleteWork(id: string) {
  const { error } = await supabase.from("works").delete().eq("id", id);
  if (error) throw error;
}

export async function updatePersonal(workId: string, patch: Partial<Omit<PersonalValues, "collection_ids">>) {
  if (patch.personal_rating !== undefined) personalRating.parse(patch.personal_rating);
  const { data, error } = await supabase.from("user_library").update(patch).eq("work_id", workId).select("work_id");
  if (error) throw error;
  if (!data.length) throw new AppError("work_not_found");
}

export async function setPrivate(workId: string, isPrivate: boolean) {
  const { error } = await supabase.from("user_library").update({ is_private: isPrivate }).eq("work_id", workId);
  if (error) throw error;
}

/** Какие из найденных вариантов уже добавлены: «источник:id» → id произведения. */
export async function findLinked(externalIds: string[]): Promise<Map<string, string>> {
  if (!externalIds.length) return new Map();
  const { data, error } = await supabase
    .from("work_external_ids")
    .select("provider, external_id, work_id")
    .in("external_id", externalIds);
  if (error) throw error;
  return new Map(data.map((row) => [`${row.provider}:${row.external_id}`, row.work_id as string]));
}

// --- Оценки и саундтреки, добавленные вручную --------------------------------

export type ManualRating = Pick<
  WorkRating,
  "source_name" | "kind" | "score" | "scale_max" | "vote_count" | "source_url"
>;

export async function addManualRating(workId: string, rating: ManualRating) {
  const { error } = await supabase.from("work_ratings").insert({ ...rating, work_id: workId, provider: "manual" });
  if (error) throw error;
}
export async function deleteRating(id: string) {
  const { error } = await supabase.from("work_ratings").delete().eq("id", id);
  if (error) throw error;
}

export interface NewSoundtrack {
  title: string;
  artist: string | null;
  url: string;
  link_type: "album" | "track" | "playlist" | "other";
  source_provider: string;
}
export async function addSoundtrack(workId: string, soundtrack: NewSoundtrack) {
  const { error } = await supabase.from("soundtrack_links").insert({ ...soundtrack, work_id: workId });
  if (error) throw error;
}
export async function deleteSoundtrack(id: string) {
  const { error } = await supabase.from("soundtrack_links").delete().eq("id", id);
  if (error) throw error;
}

// --- Коллекции ----------------------------------------------------------------

export const getCollections = () => rpc("list_collections", {}, z.array(collection));

export interface CollectionValues {
  name: string;
  description: string;
  rules: SmartRules | null;
  sort_config: SortConfig;
}

export async function createCollection(values: CollectionValues): Promise<string> {
  const { data, error } = await supabase
    .from("collections")
    .insert({
      ...values,
      rules: values.rules && smartRules.parse(values.rules),
      collection_type: values.rules ? "smart" : "manual",
    })
    .select("id")
    .single();
  if (error) throw error;
  return data.id as string;
}

/** Несколько коллекций одним запросом: создаются либо все, либо ни одной. */
export async function createCollections(list: CollectionValues[]): Promise<string[]> {
  // Список сортируется по времени создания, новые сверху. У одного запроса оно общее,
  // поэтому разводим его на миллисекунды: порядок останется тем, в каком коллекции перечислены.
  const now = Date.now();
  const { data, error } = await supabase
    .from("collections")
    .insert(
      list.map((values, i) => ({
        ...values,
        rules: values.rules && smartRules.parse(values.rules),
        collection_type: values.rules ? "smart" : "manual",
        created_at: new Date(now - i).toISOString(),
      })),
    )
    .select("id");
  if (error) throw error;
  return data.map((row) => row.id as string);
}

export async function updateCollection(id: string, patch: Partial<CollectionValues & { is_pinned: boolean }>) {
  const { data, error } = await supabase.from("collections").update(patch).eq("id", id).select("id");
  if (error) throw error;
  if (!data.length) throw new AppError("collection_not_found");
}
export async function deleteCollection(id: string) {
  const { error } = await supabase.from("collections").delete().eq("id", id);
  if (error) throw error;
}
export const addToCollection = (collectionId: string, workId: string) =>
  rpc("add_to_collection", { p_collection_id: collectionId, p_work_id: workId }, nothing);
export async function removeFromCollection(collectionId: string, workId: string) {
  const { error } = await supabase
    .from("collection_items")
    .delete()
    .match({ collection_id: collectionId, work_id: workId });
  if (error) throw error;
}
export const setCollectionOrder = (collectionId: string, workIds: string[]) =>
  rpc("set_collection_order", { p_collection_id: collectionId, p_work_ids: workIds }, nothing);

// --- Аккаунт --------------------------------------------------------------------

export const exportLibrary = () => rpc("export_library", {}, z.record(z.string(), z.unknown()));
export const deleteLibraryData = () => rpc("delete_library_data", {}, nothing);
export const deleteAccount = () => rpc("delete_own_account", {}, nothing);

export async function getProfile(): Promise<{ display_name: string; color: Color | null }> {
  const { data, error } = await supabase.from("profiles").select("display_name, color").single();
  if (error) throw error;
  return data;
}
export async function updateProfile(userId: string, displayName: string) {
  const { error } = await supabase.from("profiles").update({ display_name: displayName }).eq("id", userId);
  if (error) throw error;
}

/** Записи, у которых сведения из источника старше срока (условия TMDB: не дольше 6 месяцев). */
export async function getStaleSources(olderThan: Date, limit: number) {
  const { data, error } = await supabase
    .from("work_external_ids")
    .select("work_id, provider, external_id")
    .lt("last_synced_at", olderThan.toISOString())
    .order("last_synced_at")
    .limit(limit);
  if (error) throw error;
  return data as { work_id: string; provider: string; external_id: string }[];
}
