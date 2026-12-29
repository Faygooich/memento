import { z } from "zod";
import { supabase } from "@/lib/supabase";
import { fromFunctionError } from "@/lib/errors";
import { providerList, searchResult, soundtrackCandidates, workMetadata } from "@/domain/schemas";
import type { MediaType } from "@/domain/media";

async function invoke<T extends z.ZodType>(body: Record<string, unknown>, schema: T): Promise<z.infer<T>> {
  const { data, error } = await supabase.functions.invoke("catalog", { body });
  if (error) throw await fromFunctionError(error);
  return schema.parse(data);
}

export const searchCatalog = (query: string, mediaType: MediaType | null) =>
  invoke({ action: "search", query, media_type: mediaType }, searchResult);
export const getMetadata = async (provider: string, externalId: string) =>
  (await invoke({ action: "details", provider, external_id: externalId }, z.object({ work: workMetadata }))).work;
export const searchSoundtracks = async (title: string) =>
  (await invoke({ action: "soundtracks", title }, z.object({ candidates: soundtrackCandidates }))).candidates;
export const getProviders = () => invoke({ action: "providers" }, providerList);
