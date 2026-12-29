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
  /** Эта обложка перелетает между страницами. На странице такая может быть только одна. */
  morph?: boolean;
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
export function Cover({ title, mediaType, url, size = "medium", className, morph }: CoverProps) {
  const [ready, setReady] = useState(false);
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const { hue, icon: Icon } = MEDIA[mediaType];
  const frame = cn("photo relative block aspect-2/3 w-full overflow-hidden", className);

  const morphing = morph ? { "data-morphing": true } : undefined;
  const transition = morph ? { viewTransitionName: "cover" } : undefined;

  if (url && failedUrl !== url) {
    const src = sized(url, size);
    const preview = sized(url, "medium");
    return (
      <span {...morphing} style={transition} className={cn(frame, "bg-surface-2")}>
        {/* Пока грузится большая картинка, видна уменьшенная: она уже в кеше после сетки. */}
        {size === "large" && preview !== src && (
          <img src={preview} alt="" referrerPolicy="no-referrer" className="absolute inset-0 size-full object-cover" />
        )}
        <img
          // Картинка из кеша готова сразу и не должна проявляться заново.
          ref={(img) => {
            if (img?.complete) setReady(true);
          }}
          src={src}
          alt=""
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          onLoad={() => setReady(true)}
          onError={() => setFailedUrl(url)}
          className={cn("relative size-full object-cover transition-opacity duration-300", !ready && "opacity-0")}
        />
      </span>
    );
  }
  return (
    <span
      aria-hidden
      data-placeholder
      {...morphing}
      className={cn(frame, "cover-placeholder @container")}
      style={{ "--hue": hue, ...transition } as CSSProperties}
    >
      <span className="flex size-full flex-col justify-between p-[8cqw]">
        <span className="line-clamp-6 font-display text-[max(0.7rem,20cqw)] leading-[0.9] break-words hyphens-auto uppercase">
          {title}
        </span>
        <Icon className="hidden size-[40cqw] rotate-3 self-end @min-[5rem]:block" />
      </span>
    </span>
  );
}
