import type { ComponentProps, CSSProperties } from "react";
import objects from "../../scripts/art/cutouts.json";
import order from "../../scripts/art/icons.json";
import { cn } from "@/lib/cn";

export type Icon = (props: Omit<ComponentProps<"span">, "children">) => React.JSX.Element;

/** Места знаков на ленте для деталей, которые рисует CSS: галочки, крестик в поиске. */
export const iconPositions = {
  "--check": order.indexOf("check"),
  "--cross": order.indexOf("x"),
  "--icons": order.length - 1,
};

function sprite(className: string, index: number, count: number): Icon {
  const style = { "--i": index, "--n": count - 1 } as CSSProperties;
  return function SpriteIcon({ className: extra, ...props }) {
    const label = props["aria-label"];
    return (
      <span
        {...props}
        role={label ? "img" : undefined}
        aria-hidden={!label}
        className={cn(className, extra)}
        style={style}
      />
    );
  };
}

/** Оттиск штампа из ленты icons.webp: мелкие знаки действий. Красится цветом текста. */
const stamp = (name: (typeof order)[number]) => sprite("icon", order.indexOf(name), order.length);

/** Вырезка из фотографии, лента cutouts.webp: разделы и категории. Цвета свои, мельче 28 px не ставить. */
const snip = (name: (typeof objects)[number]) => sprite("icon snip", objects.indexOf(name), objects.length);

export const Popcorn = snip("popcorn");
export const TvSet = snip("tv");
export const Lantern = snip("lantern");
export const Panda = snip("panda");
export const PandaTv = snip("panda-tv");
export const Gamepad = snip("gamepad");
export const Tome = snip("tome");
export const MangaSpread = snip("manga");
export const Cottage = snip("house");
export const Books = snip("books");
export const Suitcase = snip("suitcase");
export const Scale = snip("scale");
export const Heap = snip("heap");

export const ArrowDown = stamp("arrow-down");
export const ArrowDownUp = stamp("arrow-down-up");
export const ArrowLeft = stamp("arrow-left");
export const ArrowUp = stamp("arrow-up");
export const ArrowUpToLine = stamp("arrow-up-to-line");
export const Bookmark = stamp("bookmark");
export const Check = stamp("check");
export const ChevronDown = stamp("chevron-down");
export const CircleCheck = stamp("circle-check");
export const CircleDashed = stamp("circle-dashed");
export const Disc3 = stamp("disc-3");
export const Download = stamp("download");
export const EllipsisVertical = stamp("ellipsis-vertical");
export const ExternalLink = stamp("external-link");
export const FolderMinus = stamp("folder-minus");
export const FolderPlus = stamp("folder-plus");
export const LayoutGrid = stamp("layout-grid");
export const List = stamp("list");
export const ListOrdered = stamp("list-ordered");
export const LoaderCircle = stamp("loader-circle");
export const Lock = stamp("lock");
export const LogOut = stamp("log-out");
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
export const WandSparkles = stamp("wand-sparkles");
export const X = stamp("x");
