import { useEffect, useRef } from "react";
import { LANGUAGES, type LanguageCode } from "@plainsight/shared";
import { t } from "../i18n/index.js";

/** The language sheet: the five languages in fixed order, plus "Not set". */
export function LanguagePicker({
  value,
  onChange,
  onClose,
}: {
  value: LanguageCode | null;
  onChange: (code: LanguageCode | null) => void;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog || dialog.open) return;
    if (typeof dialog.showModal === "function") dialog.showModal();
    else dialog.setAttribute("open", "");
  }, []);

  const options: { code: LanguageCode | null; label: string }[] = [
    ...LANGUAGES.map((language) => ({
      code: language.code,
      label: language.label,
    })),
    { code: null, label: t("language.notSet") },
  ];

  return (
    <dialog
      ref={ref}
      className="sheet"
      aria-labelledby="language-title"
      onClose={onClose}
      onClick={(event) => {
        if (event.target === ref.current) ref.current?.close();
      }}
    >
      <form
        className="sheet__form"
        onSubmit={(event) => {
          event.preventDefault();
          ref.current?.close();
        }}
      >
        <h2 id="language-title" className="sheet__title">
          {t("language.title")}
        </h2>
        <p className="sheet__help">{t("language.help")}</p>
        <fieldset className="sheet__options">
          <legend className="sr-only">{t("language.title")}</legend>
          {options.map((option) => (
            <label
              key={option.code ?? "none"}
              className={
                option.code === value ? "option is-selected" : "option"
              }
            >
              <input
                type="radio"
                name="language"
                checked={option.code === value}
                onChange={() => onChange(option.code)}
              />
              <span>{option.label}</span>
            </label>
          ))}
        </fieldset>
        <button type="submit" className="btn btn--primary">
          {t("language.done")}
        </button>
      </form>
    </dialog>
  );
}
