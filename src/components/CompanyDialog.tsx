import { useState } from "react";
import { createCompany, removeMember, renameCompany, resetInvite } from "@/api/company";
import { useQueryClient } from "@tanstack/react-query";
import { queries, useLibraryMutation } from "@/api/queries";
import { LogOut, RefreshCw, X } from "@/components/icons";
import { MAX_MEMBERS, nameOf, type Company, type Member } from "@/domain/people";
import { siteUrl } from "@/lib/supabase";
import { IdentityForm } from "./IdentityForm";
import { PersonTag } from "./People";
import { Button } from "./ui/Button";
import { ConfirmDialog, Dialog } from "./ui/Dialog";
import { Field, Input } from "./ui/Field";
import { useToast } from "./ui/Toast";

export function NewCompanyDialog({
  open,
  onOpenChange,
  onCreated,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreated: (id: string) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange} title="Новая компания">
      <NewCompanyForm onCreated={onCreated} />
    </Dialog>
  );
}

function NewCompanyForm({ onCreated }: { onCreated: (id: string) => void }) {
  const [title, setTitle] = useState("");
  return (
    <IdentityForm
      taken={new Map()}
      submitLabel="Создать компанию"
      submit={(identity) => createCompany({ title: title.trim(), ...identity })}
      onDone={onCreated}
      valid={title.trim() !== ""}
    >
      <Field label="Название компании" className="w-full max-w-md">
        {(p) => (
          <Input
            {...p}
            value={title}
            maxLength={80}
            placeholder="Например, «Четверговые киноночи»"
            onChange={(e) => setTitle(e.target.value)}
          />
        )}
      </Field>
    </IdentityForm>
  );
}

/** Приглашение, участники и выход. */
export function CompanyDialog({
  company,
  open,
  onOpenChange,
  onLeft,
  onNew,
}: {
  company: Company;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onLeft: () => void;
  onNew: () => void;
}) {
  const [leaving, setLeaving] = useState(false);
  const [removing, setRemoving] = useState<Member | null>(null);
  const toast = useToast();
  const client = useQueryClient();
  const remove = useLibraryMutation((userId: string) => removeMember(company.id, userId));
  const me = company.members.find((m) => m.is_me)!;
  const alone = company.members.length === 1;

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange} title="Люди" description={company.name}>
        <div className="flex flex-col gap-6">
          <Invite company={company} />
          <section>
            <h3 className="mb-1 font-semibold">
              В компании {company.members.length} из {MAX_MEMBERS}
            </h3>
            <ul>
              {company.members.map((member) => (
                <li key={member.user_id} className="flex min-h-12 items-center border-b border-line last:border-0">
                  <PersonTag person={member} />
                  {company.is_head && !member.is_me && (
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      className="ml-auto"
                      aria-label={`Убрать из компании: ${nameOf(member)}`}
                      onClick={() => setRemoving(member)}
                    >
                      <X aria-hidden />
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          </section>
          {company.is_head && <Rename key={company.name} company={company} />}
          <div className="flex flex-wrap gap-2">
            <Button size="sm" onClick={onNew}>
              Новая компания
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setLeaving(true)}>
              <LogOut aria-hidden /> Выйти из компании
            </Button>
          </div>
        </div>
      </Dialog>
      <ConfirmDialog
        open={leaving}
        onOpenChange={setLeaving}
        title="Выйти из компании?"
        description={
          alone
            ? "Кроме вас, в ней никого нет, поэтому компания исчезнет. Ваша библиотека останется."
            : "Вы перестанете видеть оценки друзей, а они — ваши. Ваша библиотека останется."
        }
        confirmLabel="Выйти"
        onConfirm={async () => {
          await removeMember(company.id, me.user_id);
          // Сначала список компаний: он уберёт таблицу с экрана. Обновись всё сразу, она спросила бы данные,
          // которых ей уже не дадут.
          await client.invalidateQueries({ queryKey: queries.companies.queryKey });
          await client.invalidateQueries({ queryKey: ["library"], refetchType: "none" });
          toast.success(`Вы вышли из компании «${company.name}»`);
          onLeft();
        }}
      />
      <ConfirmDialog
        open={removing !== null}
        onOpenChange={(next) => !next && setRemoving(null)}
        title="Убрать из компании?"
        description={
          removing
            ? `${nameOf(removing)}: оценки исчезнут из общей таблицы. Прежняя ссылка-приглашение перестанет работать.`
            : ""
        }
        confirmLabel="Убрать"
        onConfirm={() => remove.mutateAsync(removing!.user_id)}
      />
    </>
  );
}

function Invite({ company }: { company: Company }) {
  const toast = useToast();
  const reset = useLibraryMutation(() => resetInvite(company.id));
  const link = `${siteUrl}join/${company.invite_code}`;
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
        Любой, у кого она есть, может вступить и увидеть ваши названия, статусы и оценки. Заметки и скрытые произведения
        не видит никто.
      </p>
      {company.is_head && (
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

function Rename({ company }: { company: Company }) {
  const toast = useToast();
  const [title, setTitle] = useState(company.name);
  const save = useLibraryMutation(() => renameCompany(company.id, title.trim()));
  return (
    <form
      className="flex items-end gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        save.mutate(undefined, { onSuccess: () => toast.success("Название изменено"), onError: toast.error });
      }}
    >
      <Field label="Название компании" className="flex-1">
        {(p) => <Input {...p} value={title} maxLength={80} onChange={(e) => setTitle(e.target.value)} />}
      </Field>
      <Button type="submit" busy={save.isPending} disabled={!title.trim() || title.trim() === company.name}>
        Сохранить
      </Button>
    </form>
  );
}
