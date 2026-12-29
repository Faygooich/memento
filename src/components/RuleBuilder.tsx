import { Plus, X } from "@/components/icons";
import { useQuery } from "@tanstack/react-query";
import { queries } from "@/api/queries";
import { MEDIA, MEDIA_TYPES, STATUS, STATUSES } from "@/domain/media";
import { countOf, formatRating, WORKS } from "@/domain/format";
import { RATING_VALUES } from "@/domain/rating";
import {
  changeOperator,
  needsValue,
  newCondition,
  RULE_FIELDS,
  smartRules,
  type DraftCondition,
  type DraftRules,
  type RuleField,
} from "@/domain/rules";
import { useDebounced } from "@/lib/hooks";
import { cn } from "@/lib/cn";
import { Button } from "./ui/Button";
import { Input, Select } from "./ui/Field";
import { GenreInput } from "./WorkFormFields";

function ChoiceChips({
  options,
  value,
  onChange,
  label,
}: {
  options: { value: string; label: string }[];
  value: string[];
  onChange: (value: string[]) => void;
  label: string;
}) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-1.5">
      {options.map((o) => {
        const selected = value.includes(o.value);
        return (
          <button
            key={o.value}
            type="button"
            aria-pressed={selected}
            onClick={() => onChange(selected ? value.filter((v) => v !== o.value) : [...value, o.value])}
            className={cn(
              "min-h-9 rounded-control border px-2.5 text-sm",
              selected ? "border-accent bg-accent-soft text-accent" : "border-line-strong/50 hover:bg-surface-2",
            )}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

function ValueInput({
  condition,
  index,
  onChange,
}: {
  condition: DraftCondition;
  index: number;
  onChange: (value: DraftCondition["value"]) => void;
}) {
  const label = `Значение, условие ${index + 1}`;
  const { field, value } = condition;
  const list = Array.isArray(value) ? value : [];
  switch (field) {
    case "media_type":
      return (
        <ChoiceChips
          label={label}
          value={list}
          onChange={onChange}
          options={MEDIA_TYPES.map((t) => ({ value: t, label: MEDIA[t].label }))}
        />
      );
    case "status":
      return (
        <ChoiceChips
          label={label}
          value={list}
          onChange={onChange}
          options={STATUSES.map((s) => ({ value: s, label: STATUS[s].label }))}
        />
      );
    case "genre":
      return (
        <div role="group" aria-label={label}>
          <GenreInput id={`rule-genre-${index}`} value={list} onChange={onChange} />
        </div>
      );
    case "personal_rating":
      return (
        <Select
          aria-label={label}
          value={String(value)}
          onChange={(e) => onChange(Number(e.target.value))}
          className="w-28"
        >
          {RATING_VALUES.map((v) => (
            <option key={v} value={v}>
              {formatRating(v)}
            </option>
          ))}
        </Select>
      );
    case "title":
      return (
        <Input
          aria-label={label}
          value={String(value ?? "")}
          maxLength={200}
          onChange={(e) => onChange(e.target.value)}
        />
      );
    default:
      return (
        <Input
          aria-label={label}
          type="number"
          step={1}
          className="w-32"
          value={value === null || value === undefined ? "" : String(value)}
          onChange={(e) => onChange(e.target.value === "" ? null : Number(e.target.value))}
        />
      );
  }
}

export function RuleBuilder({
  rules,
  onChange,
  error,
}: {
  rules: DraftRules;
  onChange: (rules: DraftRules) => void;
  error?: string;
}) {
  const replace = (index: number, next: DraftCondition) =>
    onChange({ ...rules, conditions: rules.conditions.map((c, i) => (i === index ? next : c)) });
  return (
    <fieldset className="flex flex-col gap-3">
      <legend className="mb-1.5 text-sm font-medium">Что попадает в коллекцию</legend>
      <Select
        aria-label="Как сочетать условия"
        value={rules.match}
        onChange={(e) => onChange({ ...rules, match: e.target.value as DraftRules["match"] })}
      >
        <option value="all">Выполнены все условия</option>
        <option value="any">Выполнено любое из условий</option>
      </Select>
      {rules.conditions.map((condition, i) => (
        <div key={i} className="flex flex-col gap-2 rounded-control border border-line p-3">
          <div className="flex gap-2">
            <Select
              aria-label={`Поле, условие ${i + 1}`}
              value={condition.field}
              onChange={(e) => replace(i, newCondition(e.target.value as RuleField))}
            >
              {Object.entries(RULE_FIELDS).map(([field, info]) => (
                <option key={field} value={field}>
                  {info.label}
                </option>
              ))}
            </Select>
            <Select
              aria-label={`Оператор, условие ${i + 1}`}
              value={condition.op}
              onChange={(e) => replace(i, changeOperator(condition, e.target.value))}
            >
              {RULE_FIELDS[condition.field].ops.map(([op, label]) => (
                <option key={op} value={op}>
                  {label}
                </option>
              ))}
            </Select>
            <Button
              variant="ghost"
              size="icon"
              aria-label={`Убрать условие ${i + 1}`}
              disabled={rules.conditions.length === 1}
              onClick={() => onChange({ ...rules, conditions: rules.conditions.filter((_, index) => index !== i) })}
            >
              <X aria-hidden />
            </Button>
          </div>
          {needsValue(condition.op) && (
            <ValueInput condition={condition} index={i} onChange={(value) => replace(i, { ...condition, value })} />
          )}
        </div>
      ))}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Button
          size="sm"
          disabled={rules.conditions.length >= 20}
          onClick={() => onChange({ ...rules, conditions: [...rules.conditions, newCondition("personal_rating")] })}
        >
          <Plus aria-hidden /> Ещё условие
        </Button>
        <RulePreview rules={rules} />
      </div>
      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
    </fieldset>
  );
}

function RulePreview({ rules }: { rules: DraftRules }) {
  const parsed = smartRules.safeParse(useDebounced(rules, 400));
  const preview = useQuery({ ...queries.entries({ p_rules: parsed.data, p_limit: 1 }), enabled: parsed.success });
  return (
    <p role="status" className="text-sm text-ink-2">
      {!parsed.success
        ? "Заполните условия"
        : preview.isError
          ? "Не удалось посчитать"
          : preview.data
            ? `Сейчас подходит: ${countOf(preview.data.total, WORKS)}`
            : "Считаем…"}
    </p>
  );
}
