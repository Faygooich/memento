import { useState } from "react";
import { createCollection, updateCollection, type CollectionValues } from "@/api/library";
import { useLibraryMutation } from "@/api/queries";
import type { Collection } from "@/domain/schemas";
import { newCondition, smartRules, type DraftRules, type SmartRules } from "@/domain/rules";
import { cn } from "@/lib/cn";
import { RuleBuilder } from "./RuleBuilder";
import { Button } from "./ui/Button";
import { Dialog } from "./ui/Dialog";
import { ChoiceMark, Field, Input, Textarea } from "./ui/Field";
import { useToast } from "./ui/Toast";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Без коллекции — создание новой. */
  collection?: Collection;
  onSaved?: (id: string) => void;
}

export function CollectionDialog(props: Props) {
  return (
    <Dialog
      open={props.open}
      onOpenChange={props.onOpenChange}
      title={props.collection ? "Изменить коллекцию" : "Новая коллекция"}
      wide
    >
      <CollectionForm {...props} />
    </Dialog>
  );
}

const KINDS = [
  { value: false, title: "Ручная", text: "Вы сами решаете, что добавить и в каком порядке." },
  { value: true, title: "Умная", text: "Собирается сама по условиям и всегда актуальна." },
];

function CollectionForm({ onOpenChange, collection, onSaved }: Props) {
  const toast = useToast();
  const [name, setName] = useState(collection?.name ?? "");
  const [description, setDescription] = useState(collection?.description ?? "");
  const [smart, setSmart] = useState(collection?.collection_type === "smart");
  const [rules, setRules] = useState<DraftRules>(
    () => (collection?.rules as DraftRules | null) ?? { match: "all", conditions: [newCondition("media_type")] },
  );
  const [errors, setErrors] = useState<{ name?: string; rules?: string }>({});
  const save = useLibraryMutation(async (values: Omit<CollectionValues, "sort_config">) => {
    if (!collection)
      return createCollection({
        ...values,
        sort_config: smart ? { by: "added_at", dir: "desc" } : { by: "position", dir: "asc" },
      });
    await updateCollection(collection.id, values);
    return collection.id;
  });

  function submit() {
    const parsed = smart ? smartRules.safeParse(rules) : null;
    const next = {
      name: name.trim() ? undefined : "Введите название",
      rules: parsed && !parsed.success ? "Заполните значения во всех условиях" : undefined,
    };
    setErrors(next);
    if (next.name || next.rules) return;
    save.mutate(
      { name: name.trim(), description: description.trim(), rules: (parsed?.data as SmartRules | undefined) ?? null },
      {
        onSuccess: (id) => {
          toast.success(collection ? "Коллекция изменена" : "Коллекция создана");
          onOpenChange(false);
          onSaved?.(id);
        },
        onError: toast.error,
      },
    );
  }

  return (
    <form
      noValidate
      className="flex flex-col gap-5"
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      {!collection && (
        <fieldset>
          <legend className="mb-1.5 text-sm font-medium">Вид коллекции</legend>
          <div className="grid gap-2 sm:grid-cols-2">
            {KINDS.map((kind) => (
              <label
                key={kind.title}
                className={cn(
                  "slip relative flex cursor-pointer gap-3 p-4 has-focus-visible:outline-2 has-focus-visible:outline-accent",
                  smart === kind.value ? "[--slip:var(--tag-on)]" : "[--slip:var(--tag)]",
                )}
              >
                <input
                  type="radio"
                  name="kind"
                  className="absolute inset-0 cursor-pointer opacity-0"
                  checked={smart === kind.value}
                  onChange={() => setSmart(kind.value)}
                />
                <ChoiceMark selected={smart === kind.value} />
                <span>
                  <span className="font-medium">{kind.title}</span>
                  <span className="block text-sm text-ink-2">{kind.text}</span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>
      )}
      <Field label="Название" error={errors.name}>
        {(p) => <Input {...p} value={name} maxLength={120} onChange={(e) => setName(e.target.value)} />}
      </Field>
      <Field label="Описание">
        {(p) => (
          <Textarea
            {...p}
            value={description}
            maxLength={2000}
            rows={2}
            onChange={(e) => setDescription(e.target.value)}
          />
        )}
      </Field>
      {smart && <RuleBuilder rules={rules} onChange={setRules} error={errors.rules} />}
      <div className="flex justify-end gap-2">
        <Button onClick={() => onOpenChange(false)}>Отмена</Button>
        <Button type="submit" variant="primary" busy={save.isPending}>
          {collection ? "Сохранить" : "Создать"}
        </Button>
      </div>
    </form>
  );
}
