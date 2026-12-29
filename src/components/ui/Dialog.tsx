import { X } from "@/components/icons";
import { AlertDialog as Alert, Dialog as Modal } from "radix-ui";
import { useRef, useState, type ReactNode } from "react";
import { errorMessage } from "@/lib/errors";
import { cn } from "@/lib/cn";
import { Button } from "./Button";

const overlay = "fixed inset-0 z-40 bg-black/55 scrim-motion";
const panel =
  "clipping panel-motion fixed z-50 flex flex-col text-ink focus:outline-none inset-x-0 bottom-0 max-h-[92dvh] " +
  "sm:inset-auto sm:top-1/2 sm:left-1/2 sm:-translate-x-1/2 sm:-translate-y-1/2 sm:max-h-[88dvh]";

/**
 * Диалоги открываются состоянием, без Trigger, поэтому сами помнят, куда вернуть фокус.
 * Если диалог открыт из меню, его пункт к закрытию уже исчез: возвращаемся на кнопку меню.
 */
function useReturnFocus() {
  const opener = useRef<HTMLElement | null>(null);
  return {
    onOpenAutoFocus: () => {
      const active = document.activeElement as HTMLElement | null;
      const menuButton = active?.closest("[role=menu]")?.getAttribute("aria-labelledby");
      opener.current = menuButton ? document.getElementById(menuButton) : active;
    },
    onCloseAutoFocus: (event: Event) => {
      event.preventDefault();
      opener.current?.focus();
    },
  };
}

interface DialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  wide?: boolean;
  children: ReactNode;
}

export function Dialog({ open, onOpenChange, title, description, wide, children }: DialogProps) {
  const returnFocus = useReturnFocus();
  return (
    <Modal.Root open={open} onOpenChange={onOpenChange}>
      <Modal.Portal>
        <Modal.Overlay className={overlay} />
        <Modal.Content
          {...returnFocus}
          className={cn(panel, wide ? "sm:w-[min(46rem,94vw)]" : "sm:w-[min(32rem,94vw)]")}
          {...(description ? {} : { "aria-describedby": undefined })}
        >
          <header className="flex items-start justify-between gap-4 px-5 pt-5 pb-3">
            <div>
              <Modal.Title className="font-display text-heading uppercase">{title}</Modal.Title>
              {description && <Modal.Description className="mt-1 text-sm text-ink-2">{description}</Modal.Description>}
            </div>
            <Modal.Close asChild>
              <Button variant="ghost" size="icon-sm" aria-label="Закрыть" className="-mt-1 -mr-1.5">
                <X aria-hidden />
              </Button>
            </Modal.Close>
          </header>
          <div className="overflow-y-auto px-5 pt-1 pb-5">{children}</div>
        </Modal.Content>
      </Modal.Portal>
    </Modal.Root>
  );
}

interface ConfirmProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: ReactNode;
  confirmLabel: string;
  onConfirm: () => Promise<unknown>;
  disabled?: boolean;
  children?: ReactNode;
}

/** Подтверждение опасного действия. Закрывается само только после успеха. */
export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel,
  onConfirm,
  disabled,
  children,
}: ConfirmProps) {
  const returnFocus = useReturnFocus();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function confirm() {
    setBusy(true);
    setError(null);
    try {
      await onConfirm();
      onOpenChange(false);
    } catch (reason) {
      setError(errorMessage(reason));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Alert.Root
      open={open}
      onOpenChange={(next) => {
        if (busy) return;
        setError(null);
        onOpenChange(next);
      }}
    >
      <Alert.Portal>
        <Alert.Overlay className={overlay} />
        <Alert.Content {...returnFocus} className={cn(panel, "gap-3 p-5 sm:w-[min(28rem,94vw)]")}>
          <Alert.Title className="font-display text-heading uppercase">{title}</Alert.Title>
          <Alert.Description className="text-ink-2">{description}</Alert.Description>
          {children}
          {error && (
            <p role="alert" className="text-danger">
              {error}
            </p>
          )}
          <div className="mt-2 flex flex-wrap justify-end gap-2">
            <Alert.Cancel asChild>
              <Button disabled={busy}>Отмена</Button>
            </Alert.Cancel>
            <Button variant="danger" busy={busy} disabled={disabled} onClick={confirm}>
              {confirmLabel}
            </Button>
          </div>
        </Alert.Content>
      </Alert.Portal>
    </Alert.Root>
  );
}
