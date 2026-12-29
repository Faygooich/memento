import { useQuery } from "@tanstack/react-query";
import { queries } from "@/api/queries";
import { isPresetTaken, PRESET_GROUPS, type Preset } from "@/domain/presets";
import { Button } from "./ui/Button";
import { ErrorState, Loading } from "./ui/States";

interface Props {
  /** Названия отмеченных заготовок. */
  selected: ReadonlySet<string>;
  onChange: (selected: Set<string>) => void;
  error?: string;
}

/** Бланк заказа: отмечают нужные заготовки, каждая станет отдельной коллекцией. */
export function PresetPicker({ selected, onChange, error }: Props) {
  const collections = useQuery(queries.collections);
  if (collections.isPending) return <Loading className="py-3" />;
  if (collections.isError) return <ErrorState error={collections.error} onRetry={collections.refetch} />;

  function mark(presets: Preset[], on: boolean) {
    const next = new Set(selected);
    for (const { name } of presets) {
      if (on) next.add(name);
      else next.delete(name);
    }
    onChange(next);
  }

  return (
    <div className="flex flex-col gap-5">
      {PRESET_GROUPS.map((group) => {
        const free = group.presets.filter((p) => !isPresetTaken(p, collections.data));
        const allMarked = free.length > 0 && free.every((p) => selected.has(p.name));
        return (
          <fieldset key={group.title}>
            <legend className="sr-only">{group.title}</legend>
            <div className="mb-1 flex min-h-9 items-center justify-between gap-3">
              <span aria-hidden className="font-medium">
                {group.title}
              </span>
              {free.length > 1 && (
                <Button
                  variant="ghost"
                  size="sm"
                  aria-label={`${group.title}: ${allMarked ? "снять все" : "отметить все"}`}
                  onClick={() => mark(free, !allMarked)}
                >
                  {allMarked ? "Снять все" : "Отметить все"}
                </Button>
              )}
            </div>
            <div className="grid gap-x-6 sm:grid-cols-2">
              {group.presets.map((preset) => {
                const taken = !free.includes(preset);
                const hint = taken ? "уже есть" : preset.hint;
                return (
                  <label
                    key={preset.name}
                    className={
                      taken
                        ? "flex min-h-11 cursor-not-allowed items-center gap-3 px-2 text-ink-2"
                        : "paste-on flex min-h-11 cursor-pointer items-center gap-3 px-2"
                    }
                  >
                    <input
                      type="checkbox"
                      className="tick"
                      checked={!taken && selected.has(preset.name)}
                      disabled={taken}
                      onChange={(event) => mark([preset], event.target.checked)}
                    />
                    <span className="min-w-0 flex-1">{preset.name}</span>
                    {hint && <span className="text-sm text-ink-2 tabular-nums">{hint}</span>}
                  </label>
                );
              })}
            </div>
          </fieldset>
        );
      })}
      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
