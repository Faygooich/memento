import { useState, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { Identity } from "@/api/company";
import { queries, useLibraryMutation } from "@/api/queries";
import { freeColor, type Color } from "@/domain/people";
import { ColorPicker } from "./People";
import { Button } from "./ui/Button";
import { Field, Input } from "./ui/Field";
import { Loading } from "./ui/States";
import { useToast } from "./ui/Toast";

interface Props {
  taken: Map<Color, string>;
  submitLabel: string;
  submit: (identity: Identity) => Promise<string>;
  onDone: (companyId: string) => void;
  /** Поля перед именем. valid — можно ли отправлять. */
  children?: ReactNode;
  valid?: boolean;
}

/** Как человека увидят друзья: имя и цвет. Нужны, чтобы создать компанию или вступить в неё. */
export function IdentityForm(props: Props) {
  const profile = useQuery(queries.profile);
  if (profile.isPending) return <Loading className="py-3" />;
  return <Form {...props} initial={{ name: profile.data?.display_name ?? "", color: profile.data?.color ?? null }} />;
}

function Form({
  taken,
  submitLabel,
  submit,
  onDone,
  children,
  valid = true,
  initial,
}: Props & { initial: { name: string; color: Color | null } }) {
  const toast = useToast();
  const client = useQueryClient();
  const [name, setName] = useState(initial.name);
  const [chosen, setChosen] = useState(initial.color);
  // Свой цвет мог оказаться занят в этой компании, а пока форма открыта — и выбранный.
  const color = chosen && !taken.has(chosen) ? chosen : freeColor(taken);
  const save = useLibraryMutation(async (identity: Identity) => {
    const id = await submit(identity);
    await client.invalidateQueries({ queryKey: queries.profile.queryKey });
    return id;
  });
  return (
    <form
      className="flex flex-col items-start gap-5"
      onSubmit={(event) => {
        event.preventDefault();
        save.mutate(
          { name: name.trim(), color },
          {
            onSuccess: onDone,
            onError: (error) => {
              toast.error(error);
              // Цвет заняли, пока выбирали: показать, какие ещё свободны.
              void client.invalidateQueries({ queryKey: ["library", "invite"] });
            },
          },
        );
      }}
    >
      {children}
      <Field label="Ваше имя для друзей" className="w-full max-w-md">
        {(p) => (
          <Input {...p} value={name} maxLength={80} autoComplete="nickname" onChange={(e) => setName(e.target.value)} />
        )}
      </Field>
      <div className="w-full">
        <p className="text-sm font-medium">Ваш цвет</p>
        <p className="mb-3 text-sm text-ink-2">
          На бумаге этого цвета будут ваши оценки. Поменять можно в «Настройках».
        </p>
        <ColorPicker value={color} onChange={setChosen} taken={taken} />
      </div>
      <Button type="submit" variant="primary" busy={save.isPending} disabled={!valid || !name.trim()}>
        {submitLabel}
      </Button>
    </form>
  );
}
