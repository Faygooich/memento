import { useQuery } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { Link, useNavigate } from "react-router";
import { declineCollectionInvite, declineInvite, joinCollection, joinTitle } from "@/api/friends";
import { queries, useLibraryMutation } from "@/api/queries";
import { countOf, WORKS } from "@/domain/format";
import type { CollectionInvite, Invite, Person } from "@/domain/people";
import { AppError } from "@/lib/errors";
import { Cover } from "./Cover";
import { PersonTag } from "./People";
import { Button } from "./ui/Button";
import { useToast } from "./ui/Toast";

/** Приглашения от знакомых: на коллекции и на отдельные произведения. Пока их нет, не занимает места. */
export function Invites() {
  const collections = useQuery(queries.collectionInvites);
  const works = useQuery(queries.invites);
  if (!collections.data?.length && !works.data?.length) return null;
  return (
    <section aria-label="Приглашения" className="my-7">
      <ul>
        {collections.data?.map((invite) => (
          <CollectionRow key={invite.share_id} invite={invite} />
        ))}
        {works.data?.map((invite) => (
          <WorkRow key={invite.title_id} invite={invite} />
        ))}
      </ul>
    </section>
  );
}

const needsForm = (error: unknown) =>
  ["color_taken", "identity_required"].includes(
    error instanceof AppError ? error.code : ((error as { message?: string }).message ?? ""),
  );

function WorkRow({ invite }: { invite: Invite }) {
  return (
    <Row
      title={invite.display_title}
      cover={invite}
      from={invite.from}
      path={`/join/${invite.invite_code}`}
      accept={() => joinTitle(invite.invite_code, null)}
      accepted={`«${invite.display_title}» теперь с друзьями`}
      decline={() => declineInvite(invite.title_id)}
    />
  );
}

function CollectionRow({ invite }: { invite: CollectionInvite }) {
  const path = `/join/collection/${invite.invite_code}`;
  return (
    <Row
      title={invite.name}
      // Что внутри, видно на странице приглашения.
      details={
        <Link to={path} className="underline underline-offset-2">
          {invite.is_update ? "Новое в коллекции: " : "Коллекция, "}
          {countOf(invite.count, WORKS)}
        </Link>
      }
      cover={invite.cover}
      from={invite.from}
      path={path}
      accept={() => joinCollection(invite.invite_code, null)}
      accepted={`Коллекция «${invite.name}» теперь с друзьями`}
      decline={() => declineCollectionInvite(invite.share_id)}
    />
  );
}

interface RowProps {
  title: string;
  details?: ReactNode;
  cover: Pick<Invite, "display_title" | "media_type" | "cover_url">;
  from: Person;
  /** Страница приглашения: там можно выбрать другой цвет. */
  path: string;
  accept: () => Promise<unknown>;
  accepted: string;
  decline: () => Promise<unknown>;
}

function Row({ title, details, cover, from, path, ...actions }: RowProps) {
  const toast = useToast();
  const navigate = useNavigate();
  const accept = useLibraryMutation(async () => {
    await actions.accept();
    // Здесь, а не в onSuccess: принятое приглашение исчезает со страницы раньше.
    toast.success(actions.accepted);
  });
  const decline = useLibraryMutation(actions.decline);
  const busy = accept.isPending || decline.isPending;
  return (
    <li className="flex items-center gap-x-3 gap-y-2 border-y border-line py-2 not-first:border-t-0 max-sm:flex-wrap">
      <span className="w-10 shrink-0">
        <Cover title={cover.display_title} mediaType={cover.media_type} url={cover.cover_url} size="small" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="line-clamp-2 leading-snug font-medium break-words">{title}</p>
        {details && <p className="text-sm">{details}</p>}
        <p className="mt-1 flex min-w-0 items-center gap-2 text-sm text-ink-2">
          Вас зовёт <PersonTag person={from} />
        </p>
      </div>
      <div className="flex shrink-0 gap-2 max-sm:basis-full max-sm:pl-13">
        <Button
          size="sm"
          aria-label={`Принять: ${title}`}
          busy={accept.isPending}
          disabled={busy}
          onClick={() =>
            accept.mutate(undefined, {
              onError: (error) =>
                // Цвет занят: выбрать другой можно на странице приглашения.
                needsForm(error) ? navigate(path) : toast.error(error),
            })
          }
        >
          Принять
        </Button>
        <Button
          size="sm"
          variant="ghost"
          aria-label={`Отказаться: ${title}`}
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
