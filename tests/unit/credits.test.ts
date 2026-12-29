import { expect, test } from "vitest";
import { PHOTOS } from "@/domain/credits";
import objects from "../../scripts/art/objects.json";

test("каждый снимок из вырезок подписан в «Настройках»", () => {
  const credited = PHOTOS.map(({ title, author, page }) => ({ title, author, page }));
  for (const { title, author, page } of Object.values(objects))
    expect(credited).toContainEqual({ title, author, page });
});
