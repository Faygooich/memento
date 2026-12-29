/** Склеивает классы, пропуская ложные значения. */
export const cn = (...classes: (string | false | null | undefined)[]) => classes.filter(Boolean).join(" ");
