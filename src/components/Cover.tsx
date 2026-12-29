import { useState, type CSSProperties } from "react";
import { MEDIA, type MediaType } from "@/domain/media";
import { cn } from "@/lib/cn";

interface CoverProps {
  title: string;
  mediaType: MediaType;
  url: string | null;
  /** small — списки и коллажи, medium — сетка, large — карточка. */
  size?: "small" | "medium" | "large";
  className?: string;
}

const TMDB_WIDTH = { small: "w185", medium: "w342", large: "w500" };

/** У TMDB и Open Library есть готовые уменьшенные копии: не грузим большие картинки в сетку. */
function sized(url: string, size: keyof typeof TMDB_WIDTH): string {
  if (url.startsWith("https://image.tmdb.org/t/p/")) return url.replace(/\/t\/p\/w\d+\//, `/t/p/${TMDB_WIDTH[size]}/`);
  if (size !== "large" && url.startsWith("https://covers.openlibrary.org/")) return url.replace(/-L\.jpg$/, "-M.jpg");
  return url;
}

/**
 * Обложка в едином формате 2:3. Если картинки нет или она не загрузилась — название,
 * набранное как на плакате. Декоративна: название всегда есть рядом текстом.
 */
export function Cover({ title, mediaType, url, size = "medium", className }: CoverProps) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const { hue, icon: Icon } = MEDIA[mediaType];
  const frame = cn("photo relative block aspect-2/3 w-full overflow-hidden", className);

  if (url && failedUrl !== url) {
    return (
      <span className={cn(frame, "bg-surface-2")}>
        <img
          src={sized(url, size)}
          alt=""
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          onError={() => setFailedUrl(url)}
          className="size-full object-cover"
        />
      </span>
    );
  }
  return (
    <span
      aria-hidden
      data-placeholder
      className={cn(frame, "cover-placeholder @container")}
      style={{ "--hue": hue } as CSSProperties}
    >
      <span className="flex size-full flex-col justify-between p-[8cqw]">
        <span className="line-clamp-6 font-display text-[max(0.7rem,20cqw)] leading-[0.9] break-words hyphens-auto uppercase">
          {title}
        </span>
        <Icon className="size-[16cqw] opacity-70" />
      </span>
    </span>
  );
}
