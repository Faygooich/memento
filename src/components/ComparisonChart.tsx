import { useQuery } from "@tanstack/react-query";
import { queries } from "@/api/queries";
import { compareOpinions } from "@/domain/compare";
import { formatRating } from "@/domain/format";
import { STATUS } from "@/domain/media";
import { nameOf } from "@/domain/people";
import type { Work } from "@/domain/schemas";
import { cn } from "@/lib/cn";
import { useFriendMarks } from "@/lib/friends";

/** Вы, друзья и сайты на одной шкале до 10. */
export function ComparisonChart({ work }: { work: Work }) {
  const profile = useQuery(queries.profile);
  const friends = useFriendMarks([work.id])[work.id] ?? [];
  const { rows, people, sites } = compareOpinions(
    { rating: work.personal_rating, color: profile.data?.color ?? null },
    friends,
    work.ratings,
  );
  const unrated = friends.filter((f) => f.rating === null);
  // Одни сайты сравнивать не с кем: их оценки и так перечислены ниже.
  const comparable = rows.length > 1 && people !== null;
  if (!comparable && !unrated.length) return null;

  return (
    <div className="mb-7 max-w-prose">
      {comparable && (
        <>
          <ul aria-label="Сравнение оценок" className="flex flex-col gap-1.5">
            {rows.map((row, i) => (
              <li key={row.key} className="grid min-h-8 grid-cols-[7.5rem_1fr] items-center gap-3">
                <span className={cn("truncate", row.color === undefined && "text-ink-2")} title={row.label}>
                  {row.label}
                </span>
                <span
                  className="flex items-center gap-2"
                  data-person={row.color === undefined ? undefined : (row.color ?? "")}
                >
                  <span
                    aria-hidden
                    className={cn(
                      "h-5 inked animate-ink-right",
                      row.color === undefined ? "bg-line-strong" : row.color === null ? "bg-accent" : "bg-(--person)",
                    )}
                    style={{ animationDelay: `${i * 45}ms`, width: `calc((100% - 3rem) * ${row.value / 10})` }}
                  />
                  <span className="font-semibold tabular-nums">{formatRating(row.value)}</span>
                </span>
              </li>
            ))}
          </ul>
          {people !== null && sites !== null && (
            <p className="mt-3 text-ink-2">
              {friends.some((f) => f.rating !== null) ? "У вас с друзьями в среднем" : "У вас"} {formatRating(people)},
              у сайтов {formatRating(sites)}. Всё приведено к шкале до 10.
            </p>
          )}
        </>
      )}
      {unrated.length > 0 && (
        <p className="mt-3 text-ink-2">
          Без оценки: {unrated.map((f) => `${nameOf(f)} (${STATUS[f.status].label.toLowerCase()})`).join(", ")}.
        </p>
      )}
    </div>
  );
}
