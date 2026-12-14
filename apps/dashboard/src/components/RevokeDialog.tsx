import { useEffect, useRef } from "react";
import { messages } from "../messages.js";

interface RevokeDialogProps {
  /** The shortened device id, for the title. */
  deviceLabel: string;
  pending: boolean;
  error: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

/** A modal that asks once more before a phone loses the right to report. Mount it to open it. */
export function RevokeDialog({
  deviceLabel,
  pending,
  error,
  onCancel,
  onConfirm,
}: RevokeDialogProps) {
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
      aria-labelledby="revoke-title"
      aria-describedby="revoke-body"
      onCancel={(event) => {
        // Escape closes the dialog, except while the request is in flight.
        event.preventDefault();
        if (!pending) onCancel();
      }}
    >
      <div className="dialog__body">
        <h2 id="revoke-title" className="dialog__title">
          {messages.revokeDialogTitle(deviceLabel)}
        </h2>
        <p id="revoke-body">{messages.revokeDialogBody}</p>
        {error && (
          <p className="form-error" role="alert">
            {messages.revokeFailed}
          </p>
        )}
        <div className="dialog__actions">
          <button
            type="button"
            className="btn-secondary"
            disabled={pending}
            onClick={onCancel}
          >
            {messages.cancel}
          </button>
          <button
            type="button"
            className="btn-caution"
            disabled={pending}
            onClick={onConfirm}
          >
            {pending ? messages.revoking : messages.revokeConfirm}
          </button>
        </div>
      </div>
    </dialog>
  );
}
