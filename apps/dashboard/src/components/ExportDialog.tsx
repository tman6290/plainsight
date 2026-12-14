import { useState } from "react";
import { createExport } from "../api.js";
import { ApiRequestError } from "../errors.js";
import { messages } from "../messages.js";
import { useSession } from "../session.js";
import { Dialog } from "./Dialog.js";

interface ExportDialogProps {
  /** Reviewed reports the export will hold. */
  count: number;
  onClose: () => void;
}

/** Hands the browser a file to save, through a link that lives for one click. */
function save(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** CSV or JSON, names masked unless an admin says otherwise. Each export is logged. */
export function ExportDialog({ count, onClose }: ExportDialogProps) {
  const { session, expire } = useSession();
  const admin = session.coordinator.role === "admin";
  const [format, setFormat] = useState<"csv" | "json">("csv");
  const [masked, setMasked] = useState(true);
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  const [done, setDone] = useState<number | null>(null);

  const download = (): void => {
    setPending(true);
    setFailed(false);
    setDone(null);
    createExport(session.csrf_token, format, masked).then(
      (file) => {
        save(file.blob, file.fileName);
        setDone(file.count);
        setPending(false);
      },
      (error: unknown) => {
        setPending(false);
        if (error instanceof ApiRequestError && error.status === 401) {
          expire();
          return;
        }
        setFailed(true);
      },
    );
  };

  return (
    <Dialog
      labelledBy="export-title"
      describedBy="export-count"
      busy={pending}
      onCancel={onClose}
    >
      <h2 id="export-title" className="dialog__title">
        {messages.exportTitle}
      </h2>
      <p id="export-count">
        {count === 0 ? messages.exportNone : messages.exportCount(count)}
      </p>
      <fieldset className="choices">
        <legend className="field__label">{messages.exportFormat}</legend>
        <label className="choice">
          <input
            type="radio"
            name="export-format"
            checked={format === "csv"}
            onChange={() => setFormat("csv")}
          />
          {messages.exportCsv}
        </label>
        <label className="choice">
          <input
            type="radio"
            name="export-format"
            checked={format === "json"}
            onChange={() => setFormat("json")}
          />
          {messages.exportJson}
        </label>
      </fieldset>
      <fieldset className="choices">
        <legend className="field__label">{messages.exportNames}</legend>
        <label className="choice">
          <input
            type="radio"
            name="export-names"
            checked={masked}
            onChange={() => setMasked(true)}
          />
          {messages.exportMasked}
        </label>
        <label className="choice">
          <input
            type="radio"
            name="export-names"
            checked={!masked}
            disabled={!admin}
            onChange={() => setMasked(false)}
          />
          {messages.exportUnmasked}
        </label>
      </fieldset>
      <p className={masked ? "meta" : "form-error"}>
        {masked ? messages.exportMaskNote : messages.exportUnmaskedWarn}
      </p>
      <p className="meta">{messages.exportAudit}</p>
      <div role="status">
        {done !== null && <p className="notice">{messages.exportDone(done)}</p>}
      </div>
      {failed && (
        <p className="form-error" role="alert">
          {messages.exportFailed}
        </p>
      )}
      <div className="dialog__actions">
        <button
          type="button"
          className="btn-secondary"
          disabled={pending}
          onClick={onClose}
        >
          {done === null ? messages.cancel : messages.close}
        </button>
        <button
          type="button"
          className="btn-primary btn-primary--inline"
          disabled={pending || count === 0}
          onClick={download}
        >
          {pending ? messages.exportWorking : messages.exportGo}
        </button>
      </div>
    </Dialog>
  );
}
