import { EllipsisVertical, FolderMinus, FolderPlus, Plus, Trash2 } from "@/components/icons";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { addToCollection, deleteWork, removeFromCollection, updatePersonal } from "@/api/library";
import { queries, useLibraryMutation } from "@/api/queries";
import type { LibraryItem } from "@/domain/schemas";
import { cn } from "@/lib/cn";
import { CollectionPicker } from "./CollectionPicker";
import { ShareDialog } from "./ShareDialog";
import { ConfirmDialog, Dialog } from "./ui/Dialog";
import { ErrorState, Loading } from "./ui/States";
import { MenuContent, MenuItem, MenuRoot, MenuSeparator, MenuTrigger } from "./ui/Menu";
import { useToast } from "./ui/Toast";

type PersonalPatch = Parameters<typeof updatePersonal>[1];

/** Быстрое изменение личных полей. Пока запрос идёт, показываем новое значение; при ошибке оно откатится. */
export function usePersonalFields(workId: string, current: Pick<LibraryItem, "status" | "personal_rating">) {
  const toast = useToast();
  const mutation = useLibraryMutation((patch: PersonalPatch) => updatePersonal(workId, patch));
  const pending = mutation.isPending ? mutation.variables : undefined;
  return {
    status: pending?.status ?? current.status,
    rating: pending?.personal_rating !== undefined ? pending.personal_rating : current.personal_rating,
    change: (patch: PersonalPatch) => mutation.mutate(patch, { onError: toast.error }),
  };
}

export function DeleteWorkDialog({
  work,
  open,
  onOpenChange,
  onDeleted,
}: {
  work: { id: string; title: string };
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onDeleted?: () => void;
}) {
  const toast = useToast();
  const client = useQueryClient();
  return (
    <ConfirmDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Удалить из библиотеки?"
      description={`«${work.title}» исчезнет вместе с вашей оценкой, заметкой и местом в коллекциях. Вернуть их будет нельзя.`}
      confirmLabel="Удалить"
      onConfirm={async () => {
        await deleteWork(work.id);
        toast.success(`«${work.title}» удалено из библиотеки`);
        onDeleted?.();
        // Саму удалённую карточку не перезапрашиваем: она мигнула бы ошибкой «не найдено».
        const deleted = queries.work(work.id).queryKey.join();
        void client.invalidateQueries({
          predicate: ({ queryKey }) => queryKey[0] === "library" && queryKey.join() !== deleted,
        });
      }}
    />
  );
}

/** Коллекции произведения: отметка сразу добавляет или убирает. */
export function CollectionsDialog({
  work,
  open,
  onOpenChange,
}: {
  work: { id: string; title: string };
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange} title="Коллекции" description={work.title}>
      <WorkCollections workId={work.id} />
    </Dialog>
  );
}

function WorkCollections({ workId }: { workId: string }) {
  const toast = useToast();
  const work = useQuery(queries.work(workId));
  const toggle = useLibraryMutation(({ id, checked }: { id: string; checked: boolean }) =>
    checked ? addToCollection(id, workId) : removeFromCollection(id, workId).then(() => null),
  );
  if (work.isPending) return <Loading className="py-3" />;
  if (work.isError) return <ErrorState error={work.error} onRetry={work.refetch} />;

  const selected = new Set(work.data.collections.map((c) => c.id));
  if (toggle.isPending) {
    if (toggle.variables.checked) selected.add(toggle.variables.id);
    else selected.delete(toggle.variables.id);
  }
  return (
    <CollectionPicker
      selected={selected}
      disabled={toggle.isPending}
      onToggle={(id, checked) => toggle.mutate({ id, checked }, { onError: toast.error })}
    />
  );
}

interface MenuProps {
  item: LibraryItem;
  className?: string;
  onRemoveFromCollection?: () => void;
}

export function WorkMenu({ item, className, onRemoveFromCollection }: MenuProps) {
  const [dialog, setDialog] = useState<"share" | "collections" | "delete" | null>(null);
  const work = { id: item.work_id, title: item.display_title };
  const close = (open: boolean) => !open && setDialog(null);
  return (
    <>
      <MenuRoot>
        <MenuTrigger
          aria-label={`Действия: ${item.display_title}`}
          className={cn("grid size-9 place-items-center rounded-control", className)}
        >
          <EllipsisVertical className="size-4.5" aria-hidden />
        </MenuTrigger>
        <MenuContent>
          <MenuItem onSelect={() => setDialog("share")}>
            <Plus aria-hidden /> Позвать друзей
          </MenuItem>
          <MenuItem onSelect={() => setDialog("collections")}>
            <FolderPlus aria-hidden /> Добавить в коллекции
          </MenuItem>
          {onRemoveFromCollection && (
            <MenuItem onSelect={onRemoveFromCollection}>
              <FolderMinus aria-hidden /> Убрать из этой коллекции
            </MenuItem>
          )}
          <MenuSeparator />
          <MenuItem danger onSelect={() => setDialog("delete")}>
            <Trash2 aria-hidden /> Удалить из библиотеки
          </MenuItem>
        </MenuContent>
      </MenuRoot>
      <ShareDialog work={work} open={dialog === "share"} onOpenChange={close} />
      <CollectionsDialog work={work} open={dialog === "collections"} onOpenChange={close} />
      <DeleteWorkDialog work={work} open={dialog === "delete"} onOpenChange={close} />
    </>
  );
}
