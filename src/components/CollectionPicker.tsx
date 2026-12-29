import { useQuery } from "@tanstack/react-query";
import { Plus } from "@/components/icons";
import { useState } from "react";
import { queries, useLibraryMutation } from "@/api/queries";
import { createCollection } from "@/api/library";
import { useToast } from "./ui/Toast";
import { Button } from "./ui/Button";
import { Input } from "./ui/Field";
import { ErrorState, Loading } from "./ui/States";

interface Props {
  selected: ReadonlySet<string>;
  onToggle: (collectionId: string, checked: boolean) => void;
  disabled?: boolean;
}

/** Список ручных коллекций с отметками и созданием новой на месте. */
export function CollectionPicker({ selected, onToggle, disabled }: Props) {
  const collections = useQuery(queries.collections);
  const create = useLibraryMutation(createCollection);
  const toast = useToast();
  const [name, setName] = useState("");

  async function add() {
    try {
      const id = await create.mutateAsync({
        name: name.trim(),
        description: "",
        rules: null,
        sort_config: { by: "position", dir: "asc" },
      });
      setName("");
      onToggle(id, true);
    } catch (error) {
      toast.error(error);
    }
  }

  if (collections.isPending) return <Loading className="py-3" />;
  if (collections.isError) return <ErrorState error={collections.error} onRetry={collections.refetch} />;
  const manual = collections.data.filter((c) => c.collection_type === "manual");

  return (
    <div className="flex flex-col gap-1">
      {manual.map((c) => (
        <label
          key={c.id}
          className="flex min-h-10 cursor-pointer items-center gap-3 rounded-control px-2 hover:bg-surface-2"
        >
          <input
            type="checkbox"
            className="size-4.5 shrink-0 accent-accent"
            checked={selected.has(c.id)}
            disabled={disabled}
            onChange={(event) => onToggle(c.id, event.target.checked)}
          />
          <span className="min-w-0 break-words">{c.name}</span>
        </label>
      ))}
      <div className="mt-1 flex gap-2">
        <Input
          value={name}
          maxLength={120}
          onChange={(event) => setName(event.target.value)}
          onKeyDown={(event) => {
            if (event.key !== "Enter") return;
            event.preventDefault();
            if (name.trim() && !create.isPending) void add();
          }}
          placeholder="Новая коллекция"
          aria-label="Название новой коллекции"
        />
        <Button
          size="icon"
          aria-label="Создать коллекцию"
          disabled={!name.trim()}
          busy={create.isPending}
          onClick={add}
        >
          {!create.isPending && <Plus aria-hidden />}
        </Button>
      </div>
    </div>
  );
}
