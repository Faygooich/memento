import type { KeyboardEvent } from "react";

/** Стрелки ходят по сетке кнопок, чтобы не нажимать Tab на каждой. Вешается на саму сетку. */
export const gridKeys = (columns: number) => (event: KeyboardEvent<HTMLElement>) => {
  const step = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: columns, ArrowUp: -columns }[event.key];
  if (!step) return;
  const buttons = [...event.currentTarget.querySelectorAll("button")];
  const next = buttons[buttons.indexOf(document.activeElement as HTMLButtonElement) + step];
  if (next) {
    event.preventDefault();
    next.focus();
  }
};
