import { Pin, WandSparkles } from "@/components/icons";
import { useRef } from "react";
import { Link } from "react-router";
import { countOf, WORKS } from "@/domain/format";
import type { Collection } from "@/domain/schemas";
import { cn } from "@/lib/cn";
import { useSettlingList } from "@/lib/motion";
import { Cover } from "./Cover";

/** Сколько снимков помещается на лист; столько же обложек присылает list_collections. */
const PLACES = [0, 1, 2, 3];

/** Снимки приклеены внахлёст, каждый по-своему криво; под курсором чуть расходятся. */
const LAYOUT = [
  "-rotate-4 group-hover:-translate-x-1 group-hover:-rotate-6",
  "translate-y-1 rotate-2 group-hover:-translate-y-0.5 group-hover:rotate-3",
  "-translate-y-0.5 -rotate-2 group-hover:-translate-y-1.5 group-hover:-rotate-3",
  "translate-y-0.5 rotate-4 group-hover:translate-x-1 group-hover:rotate-6",
];

function CollectionCard({ collection: c }: { collection: Collection }) {
  return (
    <li className="min-w-0">
      <Link to={`/collections/${c.id}`} viewTransition className="group block rounded-cover">
        <span aria-hidden className="album grid grid-cols-4 items-center px-[7%]">
          {PLACES.map((i) => {
            const p = c.previews[i];
            return p ? (
              <Cover
                key={p.work_id}
                title={p.display_title}
                mediaType={p.media_type}
                url={p.cover_url}
                size="small"
                className={cn(
                  "scale-108 shadow-raised transition-[translate,rotate] duration-300 ease-settle",
                  LAYOUT[i],
                )}
              />
            ) : (
              // Пустое место на листе: след, куда ляжет снимок.
              <span key={i} className={cn("inked aspect-2/3 scale-90 bg-ink/12", LAYOUT[i])} />
            );
          })}
        </span>
        <span className="mt-3 flex items-start gap-2 text-lg leading-snug font-semibold">
          <span className="min-w-0 break-words hyphens-auto">{c.name}</span>
          {c.is_pinned && <Pin className="mt-1 size-4 shrink-0 text-ink-2" aria-label="Закреплена" />}
        </span>
        <span className="flex items-center gap-1.5 text-sm text-ink-2">
          {c.collection_type === "smart" && (
            <>
              <WandSparkles className="size-4" aria-hidden /> Умная,
            </>
          )}{" "}
          {c.count ? countOf(c.count, WORKS) : c.collection_type === "smart" ? "пока пустая" : "Пока пустая"}
        </span>
      </Link>
    </li>
  );
}

export function CollectionGrid({ collections }: { collections: Collection[] }) {
  const list = useRef<HTMLUListElement>(null);
  useSettlingList(list, collections, "cards");
  return (
    <ul ref={list} className="grid grid-cols-[repeat(auto-fill,minmax(min(20rem,100%),1fr))] gap-x-6 gap-y-8">
      {collections.map((c) => (
        <CollectionCard key={c.id} collection={c} />
      ))}
    </ul>
  );
}
