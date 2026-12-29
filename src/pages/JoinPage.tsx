import { useQuery } from "@tanstack/react-query";
import { Navigate, useNavigate, useParams } from "react-router";
import { joinTitle } from "@/api/friends";
import { queries } from "@/api/queries";
import { Cover } from "@/components/Cover";
import { IdentityForm } from "@/components/IdentityForm";
import { PersonTag } from "@/components/People";
import { ButtonLink } from "@/components/ui/Button";
import { EmptyState, ErrorState, Loading, PageHeader } from "@/components/ui/States";
import { formatYear } from "@/domain/format";
import { MEDIA } from "@/domain/media";
import { takenColors } from "@/domain/people";

/** Приглашение по ссылке: на что зовут и кто, что станет видно, имя и цвет. */
export function JoinPage() {
  const { code = "" } = useParams();
  const navigate = useNavigate();
  const invite = useQuery(queries.invite(code));
  if (invite.isPending) return <Loading />;
  if (invite.isError) return <ErrorState error={invite.error} onRetry={invite.refetch} />;
  if (!invite.data)
    return (
      <EmptyState title="Приглашение больше не действует" actions={<ButtonLink to="/library">В библиотеку</ButtonLink>}>
        Ссылку сменили или скопировали не целиком. Попросите друзей прислать новую.
      </EmptyState>
    );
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
          <ul aria-label="Кто уже здесь" className="mt-3 flex flex-wrap gap-2">
            {members.map((member) => (
              <li key={member.user_id} className="max-w-full">
                <PersonTag person={member} />
              </li>
            ))}
          </ul>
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
