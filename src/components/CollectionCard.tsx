import { Pin, WandSparkles } from "@/components/icons";
import { Link } from "react-router";
import { countOf, WORKS } from "@/domain/format";
import type { Collection } from "@/domain/schemas";
import { Cover } from "./Cover";

export function CollectionCard({ collection: c }: { collection: Collection }) {
  return (
    <li className="min-w-0">
      <Link to={`/collections/${c.id}`} viewTransition className="group block">
        <span
          aria-hidden
          className="grid aspect-5/2 grid-cols-4 items-center gap-0 bg-kraft px-5 py-3 *:odd:-rotate-3 *:even:rotate-2 *:even:translate-y-1.5 *:scale-110 group-hover:*:first:-translate-x-1.5 group-hover:*:odd:-translate-y-1.5 group-hover:*:odd:-rotate-6 group-hover:*:even:translate-y-0 group-hover:*:even:rotate-5"
        >
          {c.previews.map((p) => (
            <Cover
              key={p.work_id}
              title={p.display_title}
              mediaType={p.media_type}
              url={p.cover_url}
              size="small"
              className="transition-[translate,rotate] duration-300 ease-settle"
            />
          ))}
        </span>
        <span className="mt-2.5 flex items-start gap-2 font-headline text-2xl leading-tight group-hover:text-accent">
          <span className="min-w-0 break-words">{c.name}</span>
          {c.is_pinned && <Pin className="mt-1 size-4 shrink-0 text-ink-2" aria-label="Закреплена" />}
        </span>
        <span className="flex items-center gap-1.5 text-sm text-ink-2">
          {c.collection_type === "smart" && (
            <>
              <WandSparkles className="size-3.5" aria-hidden /> Умная,
            </>
          )}{" "}
          {countOf(c.count, WORKS)}
        </span>
      </Link>
    </li>
  );
}
export const collectionGrid = "grid grid-cols-[repeat(auto-fill,minmax(min(20rem,100%),1fr))] gap-x-6 gap-y-8";
