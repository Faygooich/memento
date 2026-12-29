import { useLayoutEffect, useRef, type RefObject } from "react";

/** Бумага ложится на стол: быстро в начале, с лёгким перелётом в конце. Та же кривая — --ease-settle в index.css. */
const SETTLE = "cubic-bezier(0.22, 1.25, 0.36, 1)";
const STAGGER_MS = 28;
const MAX_STAGGERED = 12;

const canAnimate = () =>
  typeof Element.prototype.animate === "function" && !window.matchMedia("(prefers-reduced-motion: reduce)").matches;

interface Layout {
  width: number;
  places: Map<Element, { x: number; y: number }>;
}

/**
 * Список, который перекладывается, а не перерисовывается: новые элементы ложатся по очереди,
 * оставшиеся переезжают на свои новые места. За пределами экрана ничего не движется.
 */
export function useSettlingList(list: RefObject<HTMLElement | null>, items: unknown, style: "cards" | "rows") {
  const previous = useRef<Layout>({ width: 0, places: new Map() });

  useLayoutEffect(() => {
    const root = list.current;
    if (!root) return;
    // offsetLeft и offsetTop не видят transform, поэтому незаконченное движение не сбивает замер.
    const places: Layout["places"] = new Map();
    // Место для нового произведения всегда первое и лежит на столе заранее.
    for (const el of root.querySelectorAll<HTMLElement>(":scope > :not([data-add])"))
      places.set(el, { x: el.offsetLeft, y: el.offsetTop });
    const before = previous.current;
    const width = root.clientWidth;
    previous.current = { width, places };
    if (!places.size || !canAnimate()) return;

    const origin = root.getBoundingClientRect().top - root.offsetTop;
    const onScreen = (y: number, el: HTMLElement) => origin + y < innerHeight && origin + y + el.offsetHeight > 0;
    let order = 0;
    for (const [node, now] of places) {
      const el = node as HTMLElement;
      const was = before.places.get(el);
      if (!was) {
        // Карточка, в которую как раз возвращается обложка, должна стоять на месте.
        if (!onScreen(now.y, el) || el.querySelector("[data-morphing]")) continue;
        el.animate(
          [
            {
              opacity: 0,
              transform: style === "cards" ? "translateY(22px) rotate(2deg) scale(0.96)" : "translateY(8px)",
            },
            { opacity: 1, offset: 0.5 },
            { opacity: 1, transform: "none" },
          ],
          { duration: 360, delay: Math.min(order++, MAX_STAGGERED) * STAGGER_MS, easing: SETTLE, fill: "backwards" },
        );
      } else if (before.width === width && (was.x !== now.x || was.y !== now.y)) {
        if (!onScreen(was.y, el) && !onScreen(now.y, el)) continue;
        el.animate([{ transform: `translate(${was.x - now.x}px, ${was.y - now.y}px)` }, { transform: "none" }], {
          duration: 420,
          easing: SETTLE,
        });
      }
    }
  }, [list, items, style]);
}
