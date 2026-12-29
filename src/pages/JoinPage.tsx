import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Navigate, useNavigate, useParams } from "react-router";
import { joinCollection, joinTitle } from "@/api/friends";
import { queries } from "@/api/queries";
import { Cover } from "@/components/Cover";
import { IdentityForm } from "@/components/IdentityForm";
import { PersonTag } from "@/components/People";
import { Button, ButtonLink } from "@/components/ui/Button";
import { EmptyState, ErrorState, Loading, PageHeader } from "@/components/ui/States";
import { countOf, formatYear, WORKS } from "@/domain/format";
import { MEDIA } from "@/domain/media";
import { takenColors, type Person } from "@/domain/people";

/** Приглашение по ссылке: на что зовут и кто, что станет видно, имя и цвет. */
export function JoinPage() {
  const { code = "" } = useParams();
  const navigate = useNavigate();
  const invite = useQuery(queries.invite(code));
  if (invite.isPending) return <Loading />;
  if (invite.isError) return <ErrorState error={invite.error} onRetry={invite.refetch} />;
  if (!invite.data) return <Expired />;
  const { work_id, members, ...work } = invite.data;
  if (work_id) return <Navigate to={`/work/${work_id}`} replace />;
  return (
    <div className="max-w-2xl">
      <PageHeader title="Вас зовут друзья" />
      <div className="flex items-start gap-4">
        <span className="w-24 shrink-0">
          <Cover title={work.display_title} mediaType={work.media_type} url={work.cover_url} />
        </span>
        <div className="min-w-0">
          <p className="text-lg leading-snug font-semibold break-words">{work.display_title}</p>
          <p className="text-ink-2">
            {[MEDIA[work.media_type].label, work.release_year !== null && formatYear(work.release_year)]
              .filter(Boolean)
              .join(", ")}
          </p>
          <Members people={members} />
        </div>
      </div>
      <p className="mt-5 mb-7 max-w-prose">
        Произведение появится в вашей библиотеке, если его там ещё нет. Вы увидите статус и оценку друзей, а они — ваши.
        Заметку и остальную библиотеку не увидит никто.
      </p>
      <IdentityForm
        taken={takenColors(members)}
        submitLabel="Принять"
        submit={(identity) => joinTitle(code, identity)}
        onDone={(id) => navigate(`/work/${id}`, { replace: true })}
      />
    </div>
  );
}

/** Приглашение на коллекцию: всё, что в ней лежит, и одно согласие сразу на всё. */
export function JoinCollectionPage() {
  const { code = "" } = useParams();
  const navigate = useNavigate();
  const [all, setAll] = useState(false);
  const invite = useQuery(queries.collectionInvite(code));
  if (invite.isPending) return <Loading />;
  if (invite.isError) return <ErrorState error={invite.error} onRetry={invite.refetch} />;
  if (!invite.data) return <Expired />;
  const { name, collection_id, titles, members, people } = invite.data;
  if (!titles.length) return collection_id ? <Navigate to={`/collections/${collection_id}`} replace /> : <Expired />;
  const shown = all ? titles : titles.slice(0, FIRST);
  return (
    <div className="max-w-2xl">
      <PageHeader title="Вас зовут друзья" />
      <p className="text-lg leading-snug font-semibold break-words">{name}</p>
      <p className="text-ink-2">
        {collection_id ? "Новое в коллекции: " : "Коллекция, "}
        {countOf(titles.length, WORKS)}
      </p>
      <Members people={members} />
      <ul
        aria-label="Что в коллекции"
        className="mt-6 grid grid-cols-[repeat(auto-fill,minmax(min(6rem,26vw),1fr))] gap-x-3 gap-y-4"
      >
        {shown.map((title) => (
          <li key={title.title_id} className="min-w-0">
            <Cover title={title.display_title} mediaType={title.media_type} url={title.cover_url} size="small" />
            <span className="mt-1.5 line-clamp-2 text-sm leading-snug break-words" title={title.display_title}>
              {title.display_title}
            </span>
          </li>
        ))}
      </ul>
      {shown.length < titles.length && (
        <Button className="mt-5" onClick={() => setAll(true)}>
          Показать ещё {titles.length - shown.length}
        </Button>
      )}
      <p className="mt-6 mb-7 max-w-prose">
        {collection_id
          ? "Новое добавится в вашу коллекцию. "
          : "У вас появится такая же коллекция. Чего ещё нет в библиотеке, встанет в планы, а ваши оценки останутся вашими. "}
        Вы увидите статусы и оценки друзей, а они — ваши. Заметки и остальную библиотеку не увидит никто.
      </p>
      <IdentityForm
        taken={takenColors(people)}
        submitLabel="Принять"
        submit={(identity) => joinCollection(code, identity)}
        onDone={(id) => navigate(`/collections/${id}`, { replace: true })}
      />
    </div>
  );
}

/** Столько обложек видно сразу: форма с согласием должна оставаться недалеко. */
const FIRST = 12;

const Expired = () => (
  <EmptyState title="Приглашение больше не действует" actions={<ButtonLink to="/library">В библиотеку</ButtonLink>}>
    Ссылку сменили или скопировали не целиком. Попросите друзей прислать новую.
  </EmptyState>
);

const Members = ({ people }: { people: Person[] }) => (
  <ul aria-label="Кто уже здесь" className="mt-3 flex flex-wrap gap-2">
    {people.map((member) => (
      <li key={member.user_id} className="max-w-full">
        <PersonTag person={member} />
      </li>
    ))}
  </ul>
);
