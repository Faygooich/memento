import { useState } from "react";
import { createCollection, createCollections, updateCollection, type CollectionValues } from "@/api/library";
import { useLibraryMutation } from "@/api/queries";
import { COLLECTIONS, countOf } from "@/domain/format";
import type { Collection } from "@/domain/schemas";
import { PRESETS } from "@/domain/presets";
import { newCondition, smartRules, type DraftRules, type SmartRules } from "@/domain/rules";
import { cn } from "@/lib/cn";
import { PresetPicker } from "./PresetPicker";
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
  /** Создана или изменена одна коллекция. После нескольких заготовок сразу не вызывается. */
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

type Kind = "manual" | "smart" | "preset";

const KINDS: { value: Kind; title: string; text: string }[] = [
  { value: "manual", title: "Своя", text: "Вы сами решаете, что добавить и в каком порядке." },
  { value: "smart", title: "Умная", text: "Собирается сама по условиям и всегда актуальна." },
  { value: "preset", title: "Заготовки", text: "Готовые условия: годы, оценки и статусы." },
];

function CollectionForm({ onOpenChange, collection, onSaved }: Props) {
  const toast = useToast();
  const [name, setName] = useState(collection?.name ?? "");
  const [description, setDescription] = useState(collection?.description ?? "");
  const [kind, setKind] = useState<Kind>(collection?.collection_type ?? "manual");
  const smart = kind === "smart";
  const [presets, setPresets] = useState<ReadonlySet<string>>(new Set());
  const [rules, setRules] = useState<DraftRules>(
    () => (collection?.rules as DraftRules | null) ?? { match: "all", conditions: [newCondition("media_type")] },
  );
  const [errors, setErrors] = useState<{ name?: string; rules?: string; presets?: string }>({});
  const save = useLibraryMutation(async (values: Omit<CollectionValues, "sort_config">) => {
    if (!collection)
      return createCollection({
        ...values,
        sort_config: smart ? { by: "added_at", dir: "desc" } : { by: "position", dir: "asc" },
      });
    await updateCollection(collection.id, values);
    return collection.id;
  });

  const savePresets = useLibraryMutation(createCollections);

  function submitPresets() {
    const chosen = PRESETS.filter((p) => presets.has(p.name));
    setErrors({ presets: chosen.length ? undefined : "Отметьте хотя бы одну заготовку" });
    if (!chosen.length) return;
    savePresets.mutate(
      chosen.map(({ name, rules, sort_config }) => ({ name, description: "", rules, sort_config })),
      {
        onSuccess: (ids) => {
          toast.success(ids.length === 1 ? "Коллекция создана" : `Создано: ${countOf(ids.length, COLLECTIONS)}`);
          onOpenChange(false);
          if (ids.length === 1) onSaved?.(ids[0]!);
        },
        onError: toast.error,
      },
    );
  }

  function submit() {
    if (kind === "preset") return submitPresets();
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
          <div className="grid gap-2 sm:grid-cols-3">
            {KINDS.map((option) => (
              <label
                key={option.value}
                className={cn(
                  "slip relative flex cursor-pointer gap-3 p-4 forced-colors:has-focus-visible:outline-2",
                  kind === option.value ? "[--slip:var(--tag-on)]" : "[--slip:var(--tag)]",
                )}
              >
                <input
                  type="radio"
                  name="kind"
                  className="absolute inset-0 z-1 size-full cursor-pointer opacity-0"
                  checked={kind === option.value}
                  onChange={() => setKind(option.value)}
                />
                <ChoiceMark selected={kind === option.value} />
                <span>
                  <span className="font-medium">{option.title}</span>
                  <span className="block text-sm text-ink-2">{option.text}</span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>
      )}
      {kind === "preset" ? (
        <PresetPicker selected={presets} onChange={setPresets} error={errors.presets} />
      ) : (
        <>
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
        </>
      )}
      <div className="flex justify-end gap-2">
        <Button onClick={() => onOpenChange(false)}>Отмена</Button>
        <Button type="submit" variant="primary" busy={save.isPending || savePresets.isPending}>
          {collection ? "Сохранить" : "Создать"}
        </Button>
      </div>
    </form>
  );
}
