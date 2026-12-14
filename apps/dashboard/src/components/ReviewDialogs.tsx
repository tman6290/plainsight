import { useState } from "react";
import {
  MAX_REASON_NOTE_CHARS,
  REJECT_REASONS,
  type RejectReasonCode,
  type RelatedReport,
} from "@plainsight/shared";
import { categoryLabel } from "../ai.js";
import { formatDateTime } from "../format.js";
import { messages } from "../messages.js";
import { Dialog } from "./Dialog.js";

interface CommonProps {
  pending: boolean;
  error: string;
  onCancel: () => void;
}

/** Reject asks once more, and needs a reason from the short list. */
export function RejectDialog({
  pending,
  error,
  onCancel,
  onReject,
}: CommonProps & {
  onReject: (code: RejectReasonCode, note: string | null) => void;
}) {
  const [code, setCode] = useState<RejectReasonCode | null>(null);
  const [note, setNote] = useState("");
  const noteNeeded = code === "other";
  const missing = noteNeeded && note.trim() === "";
  return (
    <Dialog
      labelledBy="reject-title"
      describedBy="reject-body"
      busy={pending}
      onCancel={onCancel}
    >
      <h2 id="reject-title" className="dialog__title">
        {messages.rejectTitle}
      </h2>
      <p id="reject-body">{messages.rejectBody}</p>
      <fieldset className="choices">
        <legend className="field__label">{messages.rejectReasonLegend}</legend>
        {REJECT_REASONS.map((reason) => (
          <label key={reason.code} className="choice">
            <input
              type="radio"
              name="reject-reason"
              checked={code === reason.code}
              onChange={() => setCode(reason.code)}
            />
            {reason.label}
          </label>
        ))}
      </fieldset>
      <div className="field">
        <label className="field__label" htmlFor="reject-note">
          {noteNeeded ? messages.rejectNote : messages.rejectNoteOptional}
        </label>
        <textarea
          id="reject-note"
          className="input input--area"
          rows={3}
          maxLength={MAX_REASON_NOTE_CHARS}
          autoComplete="off"
          value={note}
          aria-invalid={missing}
          aria-describedby={missing ? "reject-note-hint" : undefined}
          onChange={(event) => setNote(event.target.value)}
        />
        {missing && (
          <span id="reject-note-hint" className="meta">
            {messages.rejectNoteNeeded}
          </span>
        )}
      </div>
      {error !== "" && (
        <p className="form-error" role="alert">
          {error}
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
          disabled={pending || code === null || missing}
          onClick={() => {
            if (code !== null)
              onReject(code, note.trim() === "" ? null : note.trim());
          }}
        >
          {pending ? messages.saving : messages.rejectConfirm}
        </button>
      </div>
    </Dialog>
  );
}

/** Merge picks another report from the same polling unit. Both stay. */
export function MergeDialog({
  related,
  pending,
  error,
  onCancel,
  onMerge,
}: CommonProps & {
  related: readonly RelatedReport[];
  onMerge: (reportId: string) => void;
}) {
  const [chosen, setChosen] = useState<string | null>(
    related.length === 1 ? (related[0]?.report_id ?? null) : null,
  );
  return (
    <Dialog
      labelledBy="merge-title"
      describedBy="merge-body"
      busy={pending}
      onCancel={onCancel}
    >
      <h2 id="merge-title" className="dialog__title">
        {messages.mergeTitle}
      </h2>
      <p id="merge-body">
        {related.length === 0 ? messages.mergeNone : messages.mergeBody}
      </p>
      {related.length > 0 && (
        <fieldset className="choices choices--scroll">
          <legend className="field__label">{messages.mergeLegend}</legend>
          {related.map((other) => (
            <label key={other.report_id} className="choice choice--block">
              <input
                type="radio"
                name="merge-target"
                checked={chosen === other.report_id}
                onChange={() => setChosen(other.report_id)}
              />
              <span className="choice__text">
                <span>{other.snippet || messages.noText}</span>
                <span className="meta">
                  {[
                    formatDateTime(other.captured_at),
                    other.category ? categoryLabel(other.category) : null,
                    messages.statusLabels[other.status].toLowerCase(),
                    other.linked ? messages.mergeLinked : null,
                  ]
                    .filter((part) => part !== null)
                    .join(" · ")}
                </span>
              </span>
            </label>
          ))}
        </fieldset>
      )}
      {error !== "" && (
        <p className="form-error" role="alert">
          {error}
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
          className="btn-primary btn-primary--inline"
          disabled={pending || chosen === null}
          onClick={() => {
            if (chosen !== null) onMerge(chosen);
          }}
        >
          {pending ? messages.saving : messages.mergeConfirm}
        </button>
      </div>
    </Dialog>
  );
}
