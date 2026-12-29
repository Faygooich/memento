import { useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  inviteFriend,
  inviteToCollection,
  leaveCollection,
  leaveTitle,
  refreshSharedCollection,
  resetCollectionLink,
  resetLink,
  shareCollection,
  shareTitle,
  type Identity,
} from "@/api/friends";
import { queries, useLibraryMutation } from "@/api/queries";
import { LogOut, Plus, RefreshCw, X } from "@/components/icons";
import { countOf, WORKS } from "@/domain/format";
import { MAX_MEMBERS, MAX_SHARED_WORKS, nameOf, type Person, type Share } from "@/domain/people";
import type { Collection } from "@/domain/schemas";
import { siteUrl } from "@/lib/supabase";
import { IdentityForm } from "./IdentityForm";
import { PersonTag } from "./People";
import { Button } from "./ui/Button";
import { ConfirmDialog, Dialog } from "./ui/Dialog";
import { Field, Input } from "./ui/Field";
import { ErrorState, Loading } from "./ui/States";
import { useToast } from "./ui/Toast";

/** Чем делятся. Окно одно и то же, отличаются только запросы и слова. */
interface Subject {
  start: (identity: Identity | null) => Promise<string>;
  invite: (shareId: string, userId: string) => Promise<unknown>;
  leave: (shareId: string, userId: string) => Promise<unknown>;
  reset: (shareId: string) => Promise<unknown>;
  /** Путь ссылки до кода. */
  path: string;
  /** Где больше не видно оценок. */
  where: string;
  /** Что увидит принявший. */
  seen: string;
}

const workSubject = (workId: string): Subject => ({
  start: (identity) => shareTitle(workId, identity),
  invite: inviteFriend,
  leave: leaveTitle,
  reset: resetLink,
  path: "join/",
  where: "на этом произведении",
  seen: "ваши статус и оценку этого произведения",
});
const collectionSubject = (collectionId: string): Subject => ({
  start: (identity) => shareCollection(collectionId, identity),
  invite: inviteToCollection,
  leave: leaveCollection,
  reset: resetCollectionLink,
  path: "join/collection/",
  where: "на произведениях этой коллекции",
  seen: "ваши статусы и оценки произведений из этой коллекции",
});

interface DialogState {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/** Позвать друзей на одно произведение: знакомых — кнопкой, остальных — ссылкой. */
export function ShareDialog({ work, ...state }: DialogState & { work: { id: string; title: string } }) {
  return (
    <Dialog {...state} title="Позвать друзей" description={work.title}>
      <WorkSharing workId={work.id} />
    </Dialog>
  );
}

/** То же для коллекции: одно приглашение сразу на всё, что в ней лежит. */
export function ShareCollectionDialog({
  collection,
  ...state
}: DialogState & { collection: Pick<Collection, "id" | "name" | "count"> }) {
  return (
    <Dialog {...state} title="Позвать друзей" description={collection.name}>
      <CollectionSharing collection={collection} />
    </Dialog>
  );
}

function WorkSharing({ workId }: { workId: string }) {
  const shares = useQuery(queries.shares(workId));
  const subject = workSubject(workId);
  if (shares.isPending) return <Loading className="py-3" />;
  if (shares.isError) return <ErrorState error={shares.error} onRetry={shares.refetch} />;
  if (shares.data.length)
    return (
      <div className="flex flex-col gap-10">
        {shares.data.map((share) => (
          <Shared key={share.id} subject={subject} share={share} />
        ))}
      </div>
    );
  return (
    <Beginning subject={subject}>
      Друзья увидят ваши статус и оценку этого произведения, а вы — их. Заметку и остальную библиотеку не увидит никто.
    </Beginning>
  );
}

function CollectionSharing({ collection: c }: { collection: Pick<Collection, "id" | "count"> }) {
  const toast = useToast();
  const share = useQuery(queries.collectionShare(c.id));
  const refresh = useLibraryMutation(() => refreshSharedCollection(c.id));
  const subject = collectionSubject(c.id);
  if (share.isPending) return <Loading className="py-3" />;
  if (share.isError) return <ErrorState error={share.error} onRetry={share.refetch} />;
  if (share.data)
    return (
      <div className="flex flex-col gap-6">
        {share.data.changed && (
          <div>
            <p className="mb-3">
              С тех пор коллекция изменилась, а друзей зовут на прежний состав.
              {share.data.members.length > 1 && " Кто уже здесь, получит приглашение на новое."}
            </p>
            <Button
              busy={refresh.isPending}
              onClick={() =>
                refresh.mutate(undefined, {
                  onSuccess: () => toast.success("Состав обновлён"),
                  onError: toast.error,
                })
              }
            >
              {!refresh.isPending && <RefreshCw aria-hidden />} Обновить состав
            </Button>
          </div>
        )}
        <Shared subject={subject} share={share.data} />
      </div>
    );
  if (c.count > MAX_SHARED_WORKS)
    return (
      <p>
        В коллекции {countOf(c.count, WORKS)}, а за раз можно поделиться только {MAX_SHARED_WORKS}. Разложите её на
        несколько поменьше.
      </p>
    );
  return (
    <Beginning subject={subject}>
      Одно приглашение сразу на всё: {countOf(c.count, WORKS)}. Друзья получат такую же коллекцию и смогут поставить
      свои оценки. Вы увидите их статусы и оценки, а они — ваши. Заметки и остальную библиотеку не увидит никто.
    </Beginning>
  );
}

/** Ещё никого не звали. */
function Beginning({ subject, children }: { subject: Subject; children: ReactNode }) {
  const profile = useQuery(queries.profile);
  if (profile.isPending) return <Loading className="py-3" />;
  return (
    <div className="flex flex-col gap-6">
      <p>{children}</p>
      {profile.data?.color && profile.data.display_name.trim() ? (
        <Starter subject={subject} />
      ) : (
        <IdentityForm taken={new Map()} submitLabel="Дальше" submit={subject.start} />
      )}
    </div>
  );
}

/** Запись появится, только когда выберут человека или попросят ссылку. */
function Starter({ subject }: { subject: Subject }) {
  const toast = useToast();
  const start = useLibraryMutation(() => subject.start(null));
  return (
    <>
      <Acquaintances subject={subject} />
      <Button
        variant="primary"
        className="self-start"
        busy={start.isPending}
        onClick={() => start.mutate(undefined, { onError: toast.error })}
      >
        Получить ссылку
      </Button>
    </>
  );
}

/** Знакомые, которых здесь ещё нет: приглашение появится у них на сайте. */
function Acquaintances({ subject, share }: { subject: Subject; share?: Share }) {
  const toast = useToast();
  const friends = useQuery(queries.friends);
  const call = useLibraryMutation(async (friend: Person) => {
    await subject.invite(share?.id ?? (await subject.start(null)), friend.user_id);
    // Здесь, а не в onSuccess: после первого приглашения содержимое окна сменяется раньше.
    toast.success(`${nameOf(friend)}: приглашение отправлено`);
  });
  const here = new Set([...(share?.members ?? []), ...(share?.invited ?? [])].map((p) => p.user_id));
  const others = friends.data?.filter((f) => !here.has(f.user_id)) ?? [];
  if (!others.length || here.size >= MAX_MEMBERS) return null;
  return (
    <section>
      <h3 className="mb-1 font-semibold">Кого позвать</h3>
      <ul>
        {others.map((friend) => (
          <li key={friend.user_id} className="flex min-h-12 items-center gap-3 border-b border-line last:border-0">
            <PersonTag person={friend} />
            <Button
              size="sm"
              className="ml-auto"
              aria-label={`Позвать: ${nameOf(friend)}`}
              busy={call.isPending && call.variables.user_id === friend.user_id}
              disabled={call.isPending}
              onClick={() => call.mutate(friend, { onError: toast.error })}
            >
              <Plus aria-hidden /> Позвать
            </Button>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Shared({ subject, share }: { subject: Subject; share: Share }) {
  const toast = useToast();
  const [removing, setRemoving] = useState<Person | null>(null);
  const remove = useLibraryMutation((userId: string) => subject.leave(share.id, userId));
  const me = share.members.find((m) => m.is_me)!;
  const alone = share.members.length === 1;
  return (
    <div className="flex flex-col gap-6">
      <Acquaintances subject={subject} share={share} />
      <InviteLink subject={subject} share={share} />
      {(!alone || share.invited.length > 0) && (
        <section>
          <h3 className="mb-1 font-semibold">
            Уже здесь: {share.members.length} из {MAX_MEMBERS}
          </h3>
          <ul>
            {share.members.map((member) => (
              <li key={member.user_id} className="flex min-h-12 items-center border-b border-line last:border-0">
                <PersonTag person={member} />
                {share.is_head && !member.is_me && (
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    className="ml-auto"
                    aria-label={`Убрать: ${nameOf(member)}`}
                    onClick={() => setRemoving(member)}
                  >
                    <X aria-hidden />
                  </Button>
                )}
              </li>
            ))}
            {share.invited.map((guest) => (
              <li key={guest.user_id} className="flex min-h-12 items-center gap-3 border-b border-line last:border-0">
                <PersonTag person={guest} />
                <span className="text-sm text-ink-2">ещё не ответили</span>
                {(guest.by_me || share.is_head) && (
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    className="ml-auto"
                    aria-label={`Отменить приглашение: ${nameOf(guest)}`}
                    disabled={remove.isPending}
                    onClick={() => remove.mutate(guest.user_id, { onError: toast.error })}
                  >
                    <X aria-hidden />
                  </Button>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
      {!alone && (
        <Button size="sm" variant="ghost" className="-ml-3 self-start" onClick={() => setRemoving(me)}>
          <LogOut aria-hidden /> Перестать делиться
        </Button>
      )}
      <ConfirmDialog
        open={removing !== null}
        onOpenChange={(next) => !next && setRemoving(null)}
        title={removing?.is_me ? "Перестать делиться?" : "Убрать друга?"}
        description={
          !removing
            ? ""
            : removing.is_me
              ? `Вы и друзья больше не увидите оценки друг друга ${subject.where}. Из библиотеки ничего не пропадёт.`
              : `${nameOf(removing)}: вы больше не увидите оценки друг друга ${subject.where}. Прежняя ссылка перестанет работать.`
        }
        confirmLabel={removing?.is_me ? "Перестать" : "Убрать"}
        onConfirm={() => remove.mutateAsync(removing!.user_id)}
      />
    </div>
  );
}

function InviteLink({ subject, share }: { subject: Subject; share: Share }) {
  const toast = useToast();
  const reset = useLibraryMutation(() => subject.reset(share.id));
  const link = `${siteUrl}${subject.path}${share.invite_code}`;
  async function copy() {
    try {
      await navigator.clipboard.writeText(link);
      toast.success("Ссылка скопирована");
    } catch {
      toast.error("Браузер не дал скопировать. Выделите ссылку и скопируйте сами.");
    }
  }
  return (
    <div>
      <div className="flex items-end gap-2">
        <Field label="Ссылка-приглашение" className="flex-1">
          {(p) => <Input {...p} readOnly value={link} onFocus={(e) => e.target.select()} />}
        </Field>
        <Button variant="primary" onClick={copy}>
          Скопировать
        </Button>
      </div>
      <p className="mt-2 text-sm text-ink-2">
        Кто примет приглашение, увидит {subject.seen}. Остальную библиотеку — нет.
      </p>
      {share.is_head && (
        <Button
          size="sm"
          variant="ghost"
          className="mt-1 -ml-3"
          busy={reset.isPending}
          onClick={() =>
            reset.mutate(undefined, {
              onSuccess: () => toast.success("Прежняя ссылка больше не работает"),
              onError: toast.error,
            })
          }
        >
          {!reset.isPending && <RefreshCw aria-hidden />} Сменить ссылку
        </Button>
      )}
    </div>
  );
}
