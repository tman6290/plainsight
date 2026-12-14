import { useEffect, useRef, type ReactNode } from "react";

interface DialogProps {
  /** The id of the element that titles the dialog. */
  labelledBy: string;
  describedBy?: string;
  /** While true, Escape does not close the dialog. */
  busy: boolean;
  onCancel: () => void;
  children: ReactNode;
}

/**
 * A modal built on the browser's own <dialog>: it traps focus, closes on
 * Escape and hands focus back to the control that opened it. Mount it to
 * open it.
 */
export function Dialog({
  labelledBy,
  describedBy,
  busy,
  onCancel,
  children,
}: DialogProps) {
  const dialog = useRef<HTMLDialogElement | null>(null);

  useEffect(() => {
    const element = dialog.current;
    if (element === null) return undefined;
    const previous = document.activeElement;
    if (!element.open) element.showModal();
    return () => {
      if (element.open) element.close();
      if (previous instanceof HTMLElement && previous.isConnected) {
        previous.focus();
      }
    };
  }, []);

  return (
    <dialog
      ref={dialog}
      className="dialog"
      aria-labelledby={labelledBy}
      aria-describedby={describedBy}
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) onCancel();
      }}
    >
      <div className="dialog__body">{children}</div>
    </dialog>
  );
}
