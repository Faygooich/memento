import type { ComponentProps, CSSProperties } from "react";
import order from "../../scripts/art/icons.json";
import { cn } from "@/lib/cn";

export type Icon = (props: Omit<ComponentProps<"span">, "children">) => React.JSX.Element;

/** Места знаков на ленте для деталей, которые рисует CSS: галочки, крестик в поиске. */
export const iconPositions = {
  "--check": order.indexOf("check"),
  "--cross": order.indexOf("x"),
  "--icons": order.length - 1,
};

/**
 * Иконка — растровый оттиск из общей ленты icons.webp, а не вектор. Красится цветом текста.
 * Без aria-label считается декоративной.
 */
function stamp(name: (typeof order)[number]): Icon {
  const style = { "--i": order.indexOf(name), "--n": order.length - 1 } as CSSProperties;
  return function StampIcon({ className, ...props }) {
    const label = props["aria-label"];
    return (
      <span
        {...props}
        role={label ? "img" : undefined}
        aria-hidden={!label}
        className={cn("icon", className)}
        style={style}
      />
    );
  };
}

export const ArrowDown = stamp("arrow-down");
export const ArrowDownUp = stamp("arrow-down-up");
export const ArrowLeft = stamp("arrow-left");
export const ArrowUp = stamp("arrow-up");
export const ArrowUpToLine = stamp("arrow-up-to-line");
export const Book = stamp("book");
export const BookImage = stamp("book-image");
export const Bookmark = stamp("bookmark");
export const ChartColumn = stamp("chart-column");
export const Check = stamp("check");
export const ChevronDown = stamp("chevron-down");
export const CircleCheck = stamp("circle-check");
export const CircleDashed = stamp("circle-dashed");
export const Disc3 = stamp("disc-3");
export const Download = stamp("download");
export const EllipsisVertical = stamp("ellipsis-vertical");
export const ExternalLink = stamp("external-link");
export const Film = stamp("film");
export const Flower2 = stamp("flower-2");
export const FolderHeart = stamp("folder-heart");
export const FolderMinus = stamp("folder-minus");
export const FolderPlus = stamp("folder-plus");
export const Gamepad2 = stamp("gamepad-2");
export const House = stamp("house");
export const LayoutGrid = stamp("layout-grid");
export const LibraryBig = stamp("library-big");
export const List = stamp("list");
export const ListOrdered = stamp("list-ordered");
export const LoaderCircle = stamp("loader-circle");
export const Lock = stamp("lock");
export const LogOut = stamp("log-out");
export const Palette = stamp("palette");
export const Pencil = stamp("pencil");
export const Pin = stamp("pin");
export const PinOff = stamp("pin-off");
export const Play = stamp("play");
export const Plus = stamp("plus");
export const RefreshCw = stamp("refresh-cw");
export const Replace = stamp("replace");
export const Search = stamp("search");
export const Settings = stamp("settings");
export const Star = stamp("star");
export const StarFilled = stamp("star-filled");
export const StickyNote = stamp("sticky-note");
export const Trash2 = stamp("trash-2");
export const TriangleAlert = stamp("triangle-alert");
export const Tv = stamp("tv");
export const TvMinimalPlay = stamp("tv-minimal-play");
export const WandSparkles = stamp("wand-sparkles");
export const X = stamp("x");
