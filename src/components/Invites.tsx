import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "react-router";
import { declineInvite, joinTitle } from "@/api/friends";
import { queries, useLibraryMutation } from "@/api/queries";
import type { Invite } from "@/domain/people";
import { AppError } from "@/lib/errors";
import { Cover } from "./Cover";
import { PersonTag } from "./People";
import { Button } from "./ui/Button";
import { useToast } from "./ui/Toast";

/** Приглашения от знакомых. Пока их нет, не занимает места. */
export function Invites() {
  const invites = useQuery(queries.invites);
  if (!invites.data?.length) return null;
  return (
    <section aria-label="Приглашения" className="my-7">
      <ul>
        {invites.data.map((invite) => (
          <Row key={invite.title_id} invite={invite} />
        ))}
      </ul>
    </section>
  );
}

const needsForm = (error: unknown) =>
  ["color_taken", "identity_required"].includes(
    error instanceof AppError ? error.code : ((error as { message?: string }).message ?? ""),
  );

function Row({ invite }: { invite: Invite }) {
  const toast = useToast();
  const navigate = useNavigate();
  const accept = useLibraryMutation(async () => {
    await joinTitle(invite.invite_code, null);
    // Здесь, а не в onSuccess: принятое приглашение исчезает со страницы раньше.
    toast.success(`«${invite.display_title}» теперь с друзьями`);
  });
  const decline = useLibraryMutation(() => declineInvite(invite.title_id));
  const busy = accept.isPending || decline.isPending;
  return (
    <li className="flex items-center gap-x-3 gap-y-2 border-y border-line py-2 not-first:border-t-0 max-sm:flex-wrap">
      <span className="w-10 shrink-0">
        <Cover title={invite.display_title} mediaType={invite.media_type} url={invite.cover_url} size="small" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="line-clamp-2 leading-snug font-medium break-words">{invite.display_title}</p>
        <p className="mt-1 flex min-w-0 items-center gap-2 text-sm text-ink-2">
          Вас зовёт <PersonTag person={invite.from} />
        </p>
      </div>
      <div className="flex shrink-0 gap-2 max-sm:basis-full max-sm:pl-13">
        <Button
          size="sm"
          aria-label={`Принять: ${invite.display_title}`}
          busy={accept.isPending}
          disabled={busy}
          onClick={() =>
            accept.mutate(undefined, {
              onError: (error) =>
                // Цвет на этом произведении занят: выбрать другой можно на странице приглашения.
                needsForm(error) ? navigate(`/join/${invite.invite_code}`) : toast.error(error),
            })
          }
        >
          Принять
        </Button>
        <Button
          size="sm"
          variant="ghost"
          aria-label={`Отказаться: ${invite.display_title}`}
          busy={decline.isPending}
          disabled={busy}
          onClick={() => decline.mutate(undefined, { onError: toast.error })}
        >
          Отказаться
        </Button>
      </div>
    </li>
  );
}
