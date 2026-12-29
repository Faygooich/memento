import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { Cover } from "./Cover";
import { RatingPicker } from "./RatingPicker";
import { ConfirmDialog } from "./ui/Dialog";
import { Field, Input } from "./ui/Field";

describe("Cover", () => {
  it("заменяет несуществующую картинку названием, а новую ссылку пробует снова", () => {
    const { container, rerender } = render(
      <Cover title="Сталкер" mediaType="movie" url="https://image.tmdb.org/t/p/w500/a.jpg" />,
    );
    const image = container.querySelector("img")!;
    expect(image.src).toContain("/w342/");
    fireEvent.error(image);
    expect(container.querySelector("img")).toBeNull();
    expect(container).toHaveTextContent("Сталкер");
    rerender(<Cover title="Сталкер" mediaType="movie" url="https://image.tmdb.org/t/p/w500/b.jpg" />);
    expect(container.querySelector("img")).not.toBeNull();
  });
});

describe("RatingPicker", () => {
  it("ставит, убирает оценку и ходит по сетке стрелками", async () => {
    const onChange = vi.fn();
    const user = userEvent.setup();
    const { rerender } = render(<RatingPicker value={null} onChange={onChange} context="Дюна" />);
    await user.click(screen.getByRole("button", { name: /Моя оценка «Дюна»/ }));
    screen.getByRole("button", { name: "1" }).focus();
    await user.keyboard("{ArrowRight}{ArrowDown}{Enter}");
    expect(onChange).toHaveBeenLastCalledWith(7);
    rerender(<RatingPicker value={7} onChange={onChange} context="Дюна" />);
    await user.click(screen.getByRole("button", { name: /7 из 10/ }));
    await user.click(screen.getByRole("button", { name: "Убрать оценку" }));
    expect(onChange).toHaveBeenLastCalledWith(null);
  });
});

describe("ConfirmDialog", () => {
  it("при ошибке остаётся открытым и объясняет её", async () => {
    const close = vi.fn();
    const props = {
      open: true,
      onOpenChange: close,
      title: "Удалить?",
      description: "Навсегда",
      confirmLabel: "Удалить",
    };
    const onConfirm = vi.fn().mockRejectedValueOnce(new TypeError("Failed to fetch")).mockResolvedValue(undefined);
    render(<ConfirmDialog {...props} onConfirm={onConfirm} />);
    await userEvent.click(screen.getByRole("button", { name: "Удалить" }));
    expect(await screen.findByRole("alert")).toBeVisible();
    expect(screen.getByRole("alert")).not.toHaveTextContent("Failed to fetch");
    expect(close).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "Удалить" }));
    await waitFor(() => expect(close).toHaveBeenCalledWith(false));
  });
});

describe("Field", () => {
  it("связывает ошибку и подсказку с полем", () => {
    render(
      <Field label="Год" hint="Можно пропустить" error="Год — целое число">
        {(p) => <Input {...p} />}
      </Field>,
    );
    const input = screen.getByLabelText("Год");
    expect(input).toBeInvalid();
    expect(input).toHaveAccessibleDescription("Можно пропустить Год — целое число");
  });
});
