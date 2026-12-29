import { useState } from "react";
import { useNavigate, useSearchParams } from "react-router";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft } from "@/components/icons";
import { queries, useLibraryMutation } from "@/api/queries";
import { saveWork, type PersonalValues } from "@/api/library";
import { CollectionPicker } from "@/components/CollectionPicker";
import { SearchForm, SearchResults } from "@/components/CandidateSearch";
import { RatingPicker } from "@/components/RatingPicker";
import { StatusPicker } from "@/components/StatusPicker";
import { Button, ButtonLink } from "@/components/ui/Button";
import { Field, Textarea } from "@/components/ui/Field";
import { ErrorState, Loading, PageHeader } from "@/components/ui/States";
import { useToast } from "@/components/ui/Toast";
import { WorkFormFields } from "@/components/WorkFormFields";
import { MEDIA, MEDIA_TYPES, PROVIDERS, type MediaType } from "@/domain/media";
import { formatYear } from "@/domain/format";
import type { Metadata } from "@/domain/schemas";
import {
  changedFields,
  emptyForm,
  parseWorkForm,
  toForm,
  type FieldErrors,
  type WorkFormValues,
} from "@/domain/work-form";
import { useDebounced, usePageTitle } from "@/lib/hooks";
import { Link } from "react-router";

const parseType = (value: string | null): MediaType | null => MEDIA_TYPES.find((t) => t === value) ?? null;

/** Поиск → выбор → проверка. Всё состояние в адресе: «Назад» и обновление страницы работают. */
export function AddPage() {
  usePageTitle("Добавить произведение");
  const [params, setParams] = useSearchParams();
  const query = params.get("q") ?? "";
  const type = parseType(params.get("type"));
  const provider = params.get("provider");
  const externalId = params.get("id");

  if (provider && externalId) return <ReviewStep provider={provider} externalId={externalId} />;

  const manualParams = new URLSearchParams({ ...(query && { title: query }), ...(type && { type }) });
  const manual = { to: `/add/manual?${manualParams}`, label: "Добавить вручную" };
  return (
    <>
      <PageHeader title="Добавить произведение" meta="Введите название, остальное подтянется из каталогов." />
      <div className="flex max-w-4xl flex-col gap-6">
        <SearchForm
          key={`${query}|${type}`}
          initial={{ query, type }}
          busy={false}
          onSearch={(next) => setParams({ q: next.query, ...(next.type && { type: next.type }) })}
        />
        {query ? (
          <SearchResults
            query={query}
            type={type}
            pickLabel="Выбрать"
            manual={manual}
            onPick={(item) => {
              const next = new URLSearchParams(params);
              next.set("provider", item.provider);
              next.set("id", item.external_id);
              next.set("title", item.title);
              setParams(next);
            }}
          />
        ) : (
          <p className="text-ink-2">
            Нет в каталогах?{" "}
            <Link to={manual.to} className="text-ink underline underline-offset-2">
              Добавьте вручную
            </Link>
          </p>
        )}
      </div>
    </>
  );
}

/** В списке человек мог видеть русское название издания, а у произведения в каталоге оно английское. */
function withChosenTitle(source: Metadata, chosen: string | null): WorkFormValues {
  const form = toForm(source);
  const title = chosen?.trim();
  if (!title || title === form.display_title) return form;
  const others = form.alt_titles.split("\n").filter((other) => other && other !== title);
  return { ...form, display_title: title, alt_titles: [form.display_title, ...others].join("\n") };
}

function ReviewStep({ provider, externalId }: { provider: string; externalId: string }) {
  const [params] = useSearchParams();
  const metadata = useQuery(queries.metadata(provider, externalId));
  const back = new URLSearchParams(params);
  back.delete("provider");
  back.delete("id");
  back.delete("title");
  const backLink = (
    <ButtonLink variant="ghost" size="sm" to={`/add?${back}`} className="mb-3 -ml-3">
      <ArrowLeft aria-hidden /> К результатам
    </ButtonLink>
  );
  if (metadata.isPending)
    return (
      <>
        {backLink}
        <Loading label="Получаем сведения…" />
      </>
    );
  if (metadata.isError)
    return (
      <>
        {backLink}
        <ErrorState title="Не удалось получить сведения" error={metadata.error} onRetry={metadata.refetch} />
      </>
    );
  return (
    <>
      {backLink}
      <PageHeader
        title="Проверьте и сохраните"
        meta={`Сведения из ${PROVIDERS[provider] ?? provider}. Всё, что исправите, не перезапишется при обновлении.`}
      />
      <NewWorkForm
        key={`${provider}:${externalId}`}
        source={metadata.data}
        initial={withChosenTitle(metadata.data, params.get("title"))}
      />
    </>
  );
}

export function ManualAddPage() {
  usePageTitle("Добавить вручную");
  const [params] = useSearchParams();
  return (
    <>
      <PageHeader title="Добавить вручную" meta="Обязательно только название. Остальное можно дополнить позже." />
      <NewWorkForm
        source={null}
        initial={emptyForm(parseType(params.get("type")) ?? "movie", params.get("title") ?? "")}
      />
    </>
  );
}

function SimilarWarning({ title, type }: { title: string; type: MediaType }) {
  const similar = useQuery(queries.similar(useDebounced(title.trim(), 400), type));
  if (!similar.data?.length) return null;
  return (
    <div role="status" className="rounded-control bg-surface-2 px-4 py-3">
      <p className="font-medium">Похожее уже есть в библиотеке:</p>
      <ul>
        {similar.data.map((w) => (
          <li key={w.work_id}>
            <Link to={`/work/${w.work_id}`} className="underline underline-offset-2">
              {w.display_title}
              {w.release_year !== null && `, ${formatYear(w.release_year)}`}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

function NewWorkForm({ source, initial }: { source: Metadata | null; initial: WorkFormValues }) {
  const navigate = useNavigate();
  const toast = useToast();
  const [id] = useState(() => crypto.randomUUID());
  const [values, setValues] = useState(initial);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [personal, setPersonal] = useState<PersonalValues>({
    status: "planned",
    personal_rating: null,
    notes: "",
    collection_ids: [],
  });
  const save = useLibraryMutation(saveWork);

  async function submit() {
    const parsed = parseWorkForm(values);
    if ("errors" in parsed) {
      setErrors(parsed.errors);
      toast.error("Проверьте отмеченные поля");
      return;
    }
    setErrors({});
    try {
      const result = await save.mutateAsync({
        id,
        fields: parsed.data,
        source: source && { external: source.external, ratings: source.ratings, metadata: source.metadata },
        lockedFields: source ? Object.keys(changedFields(toForm(source), parsed.data)) : [],
        personal,
      });
      toast.success(result.created ? "Добавлено в библиотеку" : "Это произведение уже было в библиотеке");
      navigate(`/work/${result.work_id}`, { replace: true });
    } catch (error) {
      toast.error(error);
    }
  }

  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
      className="grid items-start gap-8 lg:grid-cols-[1fr_20rem]"
    >
      <div className="flex min-w-0 flex-col gap-4">
        {!source && <SimilarWarning title={values.display_title} type={values.media_type} />}
        <WorkFormFields values={values} errors={errors} onChange={(patch) => setValues((v) => ({ ...v, ...patch }))} />
      </div>
      <aside className="flex flex-col gap-4 clipping p-2">
        <h2 className="font-headline text-heading">Моё</h2>
        <StatusPicker
          value={personal.status}
          context={values.display_title || MEDIA[values.media_type].label}
          onChange={(status) => setPersonal((p) => ({ ...p, status }))}
        />
        <RatingPicker
          value={personal.personal_rating}
          context={values.display_title || MEDIA[values.media_type].label}
          onChange={(personal_rating) => setPersonal((p) => ({ ...p, personal_rating }))}
        />
        <Field label="Заметка">
          {(p) => (
            <Textarea
              {...p}
              rows={3}
              maxLength={20000}
              value={personal.notes}
              onChange={(e) => setPersonal((v) => ({ ...v, notes: e.target.value }))}
            />
          )}
        </Field>
        <fieldset>
          <legend className="mb-1.5 text-sm font-medium">Коллекции</legend>
          <CollectionPicker
            selected={new Set(personal.collection_ids)}
            onToggle={(cid, checked) =>
              setPersonal((p) => ({
                ...p,
                collection_ids: checked ? [...p.collection_ids, cid] : p.collection_ids.filter((c) => c !== cid),
              }))
            }
          />
        </fieldset>
        <Button type="submit" variant="primary" busy={save.isPending}>
          Сохранить в библиотеку
        </Button>
      </aside>
    </form>
  );
}
