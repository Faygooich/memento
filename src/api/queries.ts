import { keepPreviousData, QueryClient, queryOptions, useMutation, useQueryClient } from "@tanstack/react-query";
import * as api from "./library";
import * as catalog from "./catalog";
import * as friends from "./friends";
import type { LibraryFilters } from "@/domain/filters";
import type { MediaType } from "@/domain/media";
import type { LibraryItem } from "@/domain/schemas";

export const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 30_000, retry: 1, refetchOnWindowFocus: false } },
});

// Всё, что зависит от личной библиотеки, живёт под одним корнем: после любого изменения
// устаревают и списки, и умные коллекции, и статистика.
const LIBRARY = "library";

export const queries = {
  library: (filters: LibraryFilters) =>
    queryOptions({
      queryKey: [LIBRARY, "page", filters],
      queryFn: () => api.getLibrary(filters),
      placeholderData: keepPreviousData,
    }),
  entries: (args: Record<string, unknown>) =>
    queryOptions({ queryKey: [LIBRARY, "entries", args], queryFn: () => api.searchLibrary(args) }),
  facets: queryOptions({ queryKey: [LIBRARY, "facets"], queryFn: api.getFacets }),
  work: (id: string) =>
    queryOptions({
      queryKey: [LIBRARY, "work", id],
      queryFn: () => api.getWork(id),
      retry: (count, error) => count < 1 && error.message !== "work_not_found",
    }),
  similar: (title: string, type: MediaType) =>
    queryOptions({
      queryKey: [LIBRARY, "similar", title, type],
      queryFn: () => api.findSimilar(title, type),
      enabled: title.length > 0,
    }),
  linked: (ids: string[]) =>
    queryOptions({ queryKey: [LIBRARY, "linked", ids], queryFn: () => api.findLinked(ids), enabled: ids.length > 0 }),
  collections: queryOptions({ queryKey: [LIBRARY, "collections"], queryFn: api.getCollections }),
  stats: queryOptions({ queryKey: [LIBRARY, "stats"], queryFn: api.getStats }),
  // Друзья меняют своё без нашего участия, поэтому при возвращении на вкладку данные обновляются.
  friends: queryOptions({ queryKey: [LIBRARY, "friends"], queryFn: friends.getFriends, refetchOnWindowFocus: true }),
  friendMarks: (ids: string[]) =>
    queryOptions({
      queryKey: [LIBRARY, "friend-marks", ids],
      queryFn: () => friends.getFriendMarks(ids),
      enabled: ids.length > 0,
      refetchOnWindowFocus: true,
    }),
  shares: (workId: string) =>
    queryOptions({
      queryKey: [LIBRARY, "shares", workId],
      queryFn: () => friends.getShares(workId),
      refetchOnWindowFocus: true,
    }),
  collectionShare: (collectionId: string) =>
    queryOptions({
      queryKey: [LIBRARY, "collection-share", collectionId],
      queryFn: () => friends.getCollectionShare(collectionId),
      refetchOnWindowFocus: true,
    }),
  invites: queryOptions({ queryKey: [LIBRARY, "invites"], queryFn: friends.getInvites, refetchOnWindowFocus: true }),
  invite: (code: string) =>
    queryOptions({ queryKey: [LIBRARY, "invite", code], queryFn: () => friends.previewInvite(code) }),
  collectionInvites: queryOptions({
    queryKey: [LIBRARY, "collection-invites"],
    queryFn: friends.getCollectionInvites,
    refetchOnWindowFocus: true,
  }),
  // Ключ начинается как у invite: форма имени и цвета обновляет оба приглашения сразу.
  collectionInvite: (code: string) =>
    queryOptions({
      queryKey: [LIBRARY, "invite", "collection", code],
      queryFn: () => friends.previewSharedCollection(code),
    }),
  profile: queryOptions({ queryKey: ["profile"], queryFn: api.getProfile }),

  catalogSearch: (query: string, type: MediaType | null) =>
    queryOptions({
      queryKey: ["catalog", "search", query, type],
      queryFn: () => catalog.searchCatalog(query, type),
      enabled: query !== "",
      retry: false,
    }),
  metadata: (provider: string, externalId: string) =>
    queryOptions({
      queryKey: ["catalog", "details", provider, externalId],
      queryFn: () => catalog.getMetadata(provider, externalId),
      retry: false,
      staleTime: 600_000,
    }),
  soundtracks: (title: string) =>
    queryOptions({
      queryKey: ["catalog", "soundtracks", title],
      queryFn: () => catalog.searchSoundtracks(title),
      retry: false,
      staleTime: 600_000,
    }),
  providers: queryOptions({
    queryKey: ["catalog", "providers"],
    queryFn: catalog.getProviders,
    retry: false,
    staleTime: 600_000,
  }),
};

/** Произведение из любого уже загруженного списка: чтобы показать его, не дожидаясь полной карточки. */
export function useKnownItem(id: string): LibraryItem | undefined {
  const client = useQueryClient();
  return ["page", "entries"]
    .flatMap((kind) => client.getQueriesData<{ items: LibraryItem[] }>({ queryKey: [LIBRARY, kind] }))
    .flatMap(([, data]) => data?.items ?? [])
    .find((item) => item.work_id === id);
}

/** Изменение библиотеки: после успеха обновляются все зависящие от неё данные. */
export function useLibraryMutation<Args, Result>(mutationFn: (args: Args) => Promise<Result>) {
  const client = useQueryClient();
  return useMutation({ mutationFn, onSuccess: () => client.invalidateQueries({ queryKey: [LIBRARY] }) });
}
