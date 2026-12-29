import { useQuery } from "@tanstack/react-query";
import { Navigate, useNavigate, useParams } from "react-router";
import { joinCompany } from "@/api/company";
import { queries } from "@/api/queries";
import { IdentityForm } from "@/components/IdentityForm";
import { PersonTag } from "@/components/People";
import { ButtonLink } from "@/components/ui/Button";
import { EmptyState, ErrorState, Loading, PageHeader } from "@/components/ui/States";
import { takenColors } from "@/domain/people";

/** Приглашение по ссылке: кто зовёт, что станет видно, имя и цвет. */
export function JoinPage() {
  const { code = "" } = useParams();
  const navigate = useNavigate();
  const invite = useQuery(queries.invite(code));
  if (invite.isPending) return <Loading />;
  if (invite.isError) return <ErrorState error={invite.error} onRetry={invite.refetch} />;
  if (!invite.data)
    return (
      <EmptyState
        title="Приглашение больше не действует"
        actions={<ButtonLink to="/library/shared">К общей таблице</ButtonLink>}
      >
        Ссылку сменили или скопировали не целиком. Попросите друзей прислать новую.
      </EmptyState>
    );
  const company = invite.data;
  const open = (id: string) => `/library/shared?${new URLSearchParams({ company: id })}`;
  if (company.is_member) return <Navigate to={open(company.id)} replace />;
  return (
    <div className="max-w-2xl">
      <PageHeader title="Вас зовут в компанию" />
      <p className="text-lg font-semibold break-words">{company.name}</p>
      <ul aria-label="Уже в компании" className="mt-3 flex flex-wrap gap-2">
        {company.members.map((member) => (
          <li key={member.user_id} className="max-w-full">
            <PersonTag person={member} />
          </li>
        ))}
      </ul>
      <p className="mt-5 mb-7 max-w-prose">
        Участники увидят названия, статусы и оценки из вашей библиотеки, а вы — из их. Заметки и коллекции не видит
        никто, а любое произведение можно скрыть.
      </p>
      <IdentityForm
        taken={takenColors(company.members)}
        submitLabel="Вступить"
        submit={(identity) => joinCompany({ code, ...identity })}
        onDone={(id) => navigate(open(id), { replace: true })}
      />
    </div>
  );
}
