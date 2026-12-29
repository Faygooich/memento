import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { inviteFriend, leaveTitle, resetLink, shareTitle } from "@/api/friends";
import { queries, useLibraryMutation } from "@/api/queries";
import { LogOut, Plus, RefreshCw, X } from "@/components/icons";
import { MAX_MEMBERS, nameOf, type Person, type Share } from "@/domain/people";
import { siteUrl } from "@/lib/supabase";
import { IdentityForm } from "./IdentityForm";
import { PersonTag } from "./People";
import { Button } from "./ui/Button";
import { ConfirmDialog, Dialog } from "./ui/Dialog";
import { Field, Input } from "./ui/Field";
import { ErrorState, Loading } from "./ui/States";
import { useToast } from "./ui/Toast";

interface Props {
  work: { id: string; title: string };
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/** Позвать друзей на одно произведение: знакомых — кнопкой, остальных — ссылкой. */
export function ShareDialog({ work, open, onOpenChange }: Props) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange} title="Позвать друзей" description={work.title}>
      <Sharing workId={work.id} />
    </Dialog>
  );
}

function Sharing({ workId }: { workId: string }) {
  const shares = useQuery(queries.shares(workId));
  const profile = useQuery(queries.profile);
  if (shares.isPending || profile.isPending) return <Loading className="py-3" />;
  if (shares.isError) return <ErrorState error={shares.error} onRetry={shares.refetch} />;
  if (shares.data.length)
    return (
      <div className="flex flex-col gap-10">
        {shares.data.map((share) => (
          <Shared key={share.id} workId={workId} share={share} />
        ))}
      </div>
    );
  return (
    <div className="flex flex-col gap-6">
      <p>
        Друзья увидят ваши статус и оценку этого произведения, а вы — их. Заметку и остальную библиотеку не увидит
        никто.
      </p>
      {profile.data?.color && profile.data.display_name.trim() ? (
        <Starter workId={workId} />
      ) : (
        <IdentityForm taken={new Map()} submitLabel="Дальше" submit={(identity) => shareTitle(workId, identity)} />
      )}
    </div>
  );
}

/** Ещё никого не звали: запись появится, только когда выберут человека или попросят ссылку. */
function Starter({ workId }: { workId: string }) {
  const toast = useToast();
  const start = useLibraryMutation(() => shareTitle(workId, null));
  return (
    <>
      <Acquaintances workId={workId} />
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
function Acquaintances({ workId, share }: { workId: string; share?: Share }) {
  const toast = useToast();
  const friends = useQuery(queries.friends);
  const call = useLibraryMutation(async (friend: Person) => {
    await inviteFriend(share?.id ?? (await shareTitle(workId, null)), friend.user_id);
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

function Shared({ workId, share }: { workId: string; share: Share }) {
  const toast = useToast();
  const [removing, setRemoving] = useState<Person | null>(null);
  const remove = useLibraryMutation((userId: string) => leaveTitle(share.id, userId));
  const me = share.members.find((m) => m.is_me)!;
  const alone = share.members.length === 1;
  return (
    <div className="flex flex-col gap-6">
      <Acquaintances workId={workId} share={share} />
      <InviteLink share={share} />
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
              ? "Вы и друзья больше не увидите оценки друг друга на этом произведении. Ваша карточка останется."
              : `${nameOf(removing)}: вы больше не увидите оценки друг друга на этом произведении. Прежняя ссылка перестанет работать.`
        }
        confirmLabel={removing?.is_me ? "Перестать" : "Убрать"}
        onConfirm={() => remove.mutateAsync(removing!.user_id)}
      />
    </div>
  );
}

function InviteLink({ share }: { share: Share }) {
  const toast = useToast();
  const reset = useLibraryMutation(() => resetLink(share.id));
  const link = `${siteUrl}join/${share.invite_code}`;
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
        Кто примет приглашение, увидит ваши статус и оценку этого произведения. Остальную библиотеку — нет.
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
