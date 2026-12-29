import {
  ArrowDown,
  ArrowUp,
  ArrowUpToLine,
  EllipsisVertical,
  FolderPlus,
  ListOrdered,
  Pencil,
  Pin,
  PinOff,
  Plus,
  Trash2,
} from "@/components/icons";
import { useState } from "react";
import { useNavigate, useParams } from "react-router";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  addToCollection,
  deleteCollection,
  removeFromCollection,
  setCollectionOrder,
  updateCollection,
} from "@/api/library";
import { queries, useLibraryMutation } from "@/api/queries";
import { CollectionGrid } from "@/components/CollectionCard";
import { CollectionDialog } from "@/components/CollectionDialog";
import { Cover } from "@/components/Cover";
import { ShareCollectionDialog } from "@/components/ShareDialog";
import { Button, ButtonLink } from "@/components/ui/Button";
import { ConfirmDialog, Dialog } from "@/components/ui/Dialog";
import { Input } from "@/components/ui/Field";
import { MenuContent, MenuItem, MenuRoot, MenuSeparator, MenuTrigger } from "@/components/ui/Menu";
import { EmptyState, ErrorState, Loading, PageHeader } from "@/components/ui/States";
import { useToast } from "@/components/ui/Toast";
import { WorkItems, WorkItemsSkeleton, type View } from "@/components/WorkItems";
import { countOf, formatYear, WORKS } from "@/domain/format";
import { MEDIA } from "@/domain/media";
import { describeRules } from "@/domain/rules";
import type { Collection, LibraryItem } from "@/domain/schemas";
import { useDebounced, usePreference } from "@/lib/hooks";
import { SortSelect, ViewToggle } from "./LibraryPage";

export function CollectionsPage() {
  const navigate = useNavigate();
  const [creating, setCreating] = useState(false);
  const collections = useQuery(queries.collections);
  const createButton = (
    <Button variant="primary" onClick={() => setCreating(true)}>
      <Plus aria-hidden /> Новая коллекция
    </Button>
  );
  return (
    <>
      <PageHeader title="Коллекции" actions={!!collections.data?.length && createButton} />
      {collections.isPending ? (
        <Loading />
      ) : collections.isError ? (
        <ErrorState error={collections.error} onRetry={collections.refetch} />
      ) : collections.data.length === 0 ? (
        <EmptyState title="Соберите первую коллекцию" actions={createButton}>
          В свою вы складываете что угодно: «Пересмотреть зимой», «Советовали друзья». Умная собирается по условиям,
          например «игры с оценкой выше 8». Заготовки — готовые умные: по годам, оценкам и статусам.
        </EmptyState>
      ) : (
        <CollectionGrid collections={collections.data} />
      )}
      <CollectionDialog open={creating} onOpenChange={setCreating} onSaved={(id) => navigate(`/collections/${id}`)} />
    </>
  );
}

export function CollectionPage() {
  const { id = "" } = useParams();
  const collections = useQuery(queries.collections);
  const collection = collections.data?.find((c) => c.id === id);
  if (collections.isPending) return <Loading />;
  if (collections.isError) return <ErrorState error={collections.error} onRetry={collections.refetch} />;
  if (!collection) {
    return (
      <EmptyState title="Такой коллекции нет" actions={<ButtonLink to="/collections">Все коллекции</ButtonLink>}>
        Возможно, её удалили или ссылка неверна.
      </EmptyState>
    );
  }
  return <CollectionView key={id} collection={collection} />;
}

const PAGE = 96;
/** Предел одного запроса search_library; для ручной сортировки список нужен целиком. */
const ORDER_LIMIT = 500;

function CollectionView({ collection: c }: { collection: Collection }) {
  const navigate = useNavigate();
  const client = useQueryClient();
  const toast = useToast();
  const manual = c.collection_type === "manual";
  const [view, setView] = usePreference<View>("library-view", ["grid", "list"], "grid");
  const [limit, setLimit] = useState(PAGE);
  const [mode, setMode] = useState<"edit" | "delete" | "add" | "order" | "share" | null>(null);
  const close = (open: boolean) => !open && setMode(null);
  const items = useQuery({
    ...queries.entries({ p_collection: c.id, p_sort: c.sort_config.by, p_dir: c.sort_config.dir, p_limit: limit }),
    placeholderData: keepPreviousData,
  });
  const update = useLibraryMutation((patch: Parameters<typeof updateCollection>[1]) => updateCollection(c.id, patch));
  const remove = useLibraryMutation((workId: string) => removeFromCollection(c.id, workId));
  const addButton = (
    <Button variant="primary" onClick={() => setMode("add")}>
      <FolderPlus aria-hidden /> Добавить из библиотеки
    </Button>
  );

  return (
    <>
      <PageHeader
        title={c.name}
        meta={
          <div className="flex max-w-prose flex-col gap-1">
            {c.description && <p className="whitespace-pre-line">{c.description}</p>}
            {c.rules && <p>{describeRules(c.rules)}.</p>}
            <p>{countOf(c.count, WORKS)}</p>
          </div>
        }
        actions={
          <>
            {manual && c.count > 0 && addButton}
            {c.count > 0 && (
              <Button onClick={() => setMode("share")}>
                <Plus aria-hidden /> Позвать друзей
              </Button>
            )}
            <MenuRoot>
              <MenuTrigger asChild>
                <Button size="icon" aria-label="Действия с коллекцией">
                  <EllipsisVertical aria-hidden />
                </Button>
              </MenuTrigger>
              <MenuContent>
                <MenuItem onSelect={() => setMode("edit")}>
                  <Pencil aria-hidden /> Изменить
                </MenuItem>
                <MenuItem
                  onSelect={() =>
                    update.mutate(
                      { is_pinned: !c.is_pinned },
                      {
                        onSuccess: () => toast.success(c.is_pinned ? "Откреплена" : "Закреплена на главной"),
                        onError: toast.error,
                      },
                    )
                  }
                >
                  {c.is_pinned ? <PinOff aria-hidden /> : <Pin aria-hidden />}{" "}
                  {c.is_pinned ? "Открепить" : "Закрепить на главной"}
                </MenuItem>
                {manual && c.count > 1 && c.count <= ORDER_LIMIT && (
                  <MenuItem onSelect={() => setMode("order")}>
                    <ListOrdered aria-hidden /> Изменить порядок
                  </MenuItem>
                )}
                <MenuSeparator />
                <MenuItem danger onSelect={() => setMode("delete")}>
                  <Trash2 aria-hidden /> Удалить коллекцию
                </MenuItem>
              </MenuContent>
            </MenuRoot>
          </>
        }
      />

      {mode === "order" ? (
        <OrderEditor collection={c} onClose={() => setMode(null)} />
      ) : c.count === 0 ? (
        <EmptyState
          title="Пока пусто"
          actions={manual ? addButton : <Button onClick={() => setMode("edit")}>Изменить условия</Button>}
        >
          {manual
            ? "Добавьте произведения из библиотеки или с их карточек."
            : "Ни одно произведение не подходит под условия. Как только подойдёт, оно появится здесь само."}
        </EmptyState>
      ) : (
        <>
          <div className="mb-6 flex flex-wrap justify-between gap-3">
            <SortSelect
              sort={c.sort_config}
              onChange={(sort_config) => update.mutate({ sort_config }, { onError: toast.error })}
              allowed={
                manual
                  ? ["position", "added_at", "updated_at", "title", "year", "rating"]
                  : ["added_at", "updated_at", "title", "year", "rating"]
              }
            />
            <ViewToggle view={view} onChange={setView} />
          </div>
          {items.isPending ? (
            <WorkItemsSkeleton view={view} count={Math.min(12, c.count)} />
          ) : items.isError ? (
            <ErrorState error={items.error} onRetry={items.refetch} />
          ) : (
            <WorkItems
              items={items.data.items}
              view={view}
              label={`Коллекция «${c.name}»`}
              stale={items.isPlaceholderData}
              onRemoveFromCollection={
                manual
                  ? (workId) =>
                      remove.mutate(workId, {
                        onSuccess: () => toast.success("Убрано из коллекции. В библиотеке осталось"),
                        onError: toast.error,
                      })
                  : undefined
              }
            />
          )}
          {items.data && items.data.items.length < items.data.total && limit < ORDER_LIMIT && (
            <Button
              className="mx-auto mt-8 flex"
              busy={items.isPlaceholderData}
              onClick={() => setLimit(Math.min(limit + PAGE, ORDER_LIMIT))}
            >
              Показать ещё
            </Button>
          )}
          {items.data && items.data.total > ORDER_LIMIT && limit >= ORDER_LIMIT && (
            <p className="mt-8 text-center text-ink-2">
              Показаны первые {ORDER_LIMIT}. Остальное найдётся через библиотеку и её фильтры.
            </p>
          )}
        </>
      )}

      <ShareCollectionDialog collection={c} open={mode === "share"} onOpenChange={close} />
      <CollectionDialog collection={c} open={mode === "edit"} onOpenChange={close} />
      <ConfirmDialog
        open={mode === "delete"}
        onOpenChange={close}
        title="Удалить коллекцию?"
        description={`Коллекция «${c.name}» исчезнет, а сами произведения останутся в библиотеке.`}
        confirmLabel="Удалить коллекцию"
        onConfirm={async () => {
          await deleteCollection(c.id);
          toast.success(`Коллекция «${c.name}» удалена`);
          navigate("/collections", { replace: true });
          // Страница удалённой коллекции ещё на экране: её запросы не повторяем, они вернули бы «не найдено».
          void client.invalidateQueries({
            predicate: ({ queryKey }) => queryKey[0] === "library" && !JSON.stringify(queryKey).includes(c.id),
          });
        }}
      />
      <Dialog open={mode === "add"} onOpenChange={close} title="Добавить из библиотеки" description={c.name}>
        <AddItems collection={c} />
      </Dialog>
    </>
  );
}

function AddItems({ collection }: { collection: Collection }) {
  const toast = useToast();
  const [query, setQuery] = useState("");
  const debounced = useDebounced(query.trim(), 250);
  const results = useQuery({
    ...queries.entries({ p_query: debounced || null, p_limit: 30 }),
    placeholderData: keepPreviousData,
  });
  const members = useQuery(queries.entries({ p_collection: collection.id, p_limit: ORDER_LIMIT }));
  const inside = new Set(members.data?.items.map((i) => i.work_id));
  const add = useLibraryMutation((workId: string) => addToCollection(collection.id, workId));
  return (
    <div className="flex flex-col gap-3">
      <Input
        type="search"
        aria-label="Найти в библиотеке"
        placeholder="Найти в библиотеке"
        value={query}
        maxLength={200}
        onChange={(e) => setQuery(e.target.value)}
      />
      {results.isPending || members.isPending ? (
        <Loading className="py-3" />
      ) : results.isError ? (
        <ErrorState error={results.error} onRetry={results.refetch} />
      ) : results.data.items.length === 0 ? (
        <p className="text-ink-2">{debounced ? "В библиотеке такого нет." : "Библиотека пока пуста."}</p>
      ) : (
        <ul>
          {results.data.items.map((item) => (
            <li key={item.work_id} className="flex items-center gap-3 border-b border-line py-2 last:border-0">
              <span className="w-9 shrink-0">
                <Cover title={item.display_title} mediaType={item.media_type} url={item.cover_url} size="small" />
              </span>
              <span className="min-w-0 flex-1 break-words">
                {item.display_title}
                <span className="block text-sm text-ink-2">
                  {[MEDIA[item.media_type].label, item.release_year !== null && formatYear(item.release_year)]
                    .filter(Boolean)
                    .join(", ")}
                </span>
              </span>
              <Button
                size="sm"
                disabled={inside.has(item.work_id) || add.isPending}
                aria-label={`Добавить: ${item.display_title}`}
                onClick={() => add.mutate(item.work_id, { onError: toast.error })}
              >
                {inside.has(item.work_id) ? "Добавлено" : "Добавить"}
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function OrderEditor({ collection, onClose }: { collection: Collection; onClose: () => void }) {
  const items = useQuery(
    queries.entries({ p_collection: collection.id, p_sort: "position", p_dir: "asc", p_limit: ORDER_LIMIT }),
  );
  if (items.isPending) return <Loading />;
  if (items.isError) return <ErrorState error={items.error} onRetry={items.refetch} />;
  return <OrderList collection={collection} initial={items.data.items} onClose={onClose} />;
}

function OrderList({
  collection,
  initial,
  onClose,
}: {
  collection: Collection;
  initial: LibraryItem[];
  onClose: () => void;
}) {
  const toast = useToast();
  const [items, setItems] = useState(initial);
  const [announcement, setAnnouncement] = useState("");
  const save = useLibraryMutation(async () => {
    await setCollectionOrder(
      collection.id,
      items.map((i) => i.work_id),
    );
    if (collection.sort_config.by !== "position")
      await updateCollection(collection.id, { sort_config: { by: "position", dir: "asc" } });
  });
  function move(from: number, to: number) {
    const next = [...items];
    const [item] = next.splice(from, 1);
    next.splice(to, 0, item!);
    setItems(next);
    setAnnouncement(`${item!.display_title}: место ${to + 1} из ${items.length}`);
  }
  return (
    <div className="max-w-2xl">
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Button
          variant="primary"
          busy={save.isPending}
          onClick={() =>
            save.mutate(undefined, {
              onSuccess: () => {
                toast.success("Порядок сохранён");
                onClose();
              },
              onError: toast.error,
            })
          }
        >
          Сохранить порядок
        </Button>
        <Button disabled={save.isPending} onClick={onClose}>
          Отмена
        </Button>
      </div>
      <p className="sr-only" aria-live="polite">
        {announcement}
      </p>
      <ol>
        {items.map((item, i) => (
          <li key={item.work_id} className="flex items-center gap-3 border-b border-line py-2">
            <span className="w-7 text-right text-ink-2 tabular-nums">{i + 1}</span>
            <span className="w-9 shrink-0">
              <Cover title={item.display_title} mediaType={item.media_type} url={item.cover_url} size="small" />
            </span>
            <span className="min-w-0 flex-1 break-words">{item.display_title}</span>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={`В начало: ${item.display_title}`}
              disabled={i === 0}
              onClick={() => move(i, 0)}
            >
              <ArrowUpToLine aria-hidden />
            </Button>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={`Выше: ${item.display_title}`}
              disabled={i === 0}
              onClick={() => move(i, i - 1)}
            >
              <ArrowUp aria-hidden />
            </Button>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={`Ниже: ${item.display_title}`}
              disabled={i === items.length - 1}
              onClick={() => move(i, i + 1)}
            >
              <ArrowDown aria-hidden />
            </Button>
          </li>
        ))}
      </ol>
    </div>
  );
}
