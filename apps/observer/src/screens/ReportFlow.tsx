import { useEffect, useRef, useState } from "react";
import {
  LANGUAGES,
  MAX_TEXT_CHARS,
  type LanguageCode,
  type PollingUnit,
} from "@plainsight/shared";
import {
  IconBack,
  IconChevron,
  IconKeyboard,
  IconLock,
  IconMic,
  IconOffline,
  IconPause,
  IconPin,
  IconPlay,
  IconShield,
  IconStop,
  IconCheck,
} from "../components/icons.js";
import { Link } from "../components/Link.js";
import { Mark } from "../components/Mark.js";
import { StatusChip } from "../components/StatusChip.js";
import { Waveform } from "../components/Waveform.js";
import { formatTime } from "../format.js";
import { useOnline } from "../hooks.js";
import { t } from "../i18n/index.js";
import { getOutbox, useOutboxItems, type Draft } from "../lib/outbox.js";
import { unitLabel } from "../lib/pollingUnits.js";
import { formatClock, useRecorder } from "../lib/recorder.js";
import { browserStore } from "../lib/storage.js";
import { navigate } from "../router.js";
import { kindLabel } from "./ReportsScreen.js";
import { LanguagePicker } from "./LanguagePicker.js";

// One component owns the whole report flow: the home step, and the check and
// send step. useRecorder() lives here so both steps share one recorder.

const LANGUAGE_KEY = "ps.language.v1";

function readLanguage(): LanguageCode | null {
  const stored = browserStore.get(LANGUAGE_KEY);
  return LANGUAGES.find((language) => language.code === stored)?.code ?? null;
}

function languageName(code: LanguageCode | null): string {
  if (!code) return t("language.notSet");
  return LANGUAGES.find((language) => language.code === code)?.label ?? code;
}

export function OnlinePill() {
  const online = useOnline();
  return (
    <span
      role="status"
      className={online ? "pill pill--online" : "pill pill--offline"}
    >
      {online ? (
        <IconCheck size={16} stroke={2.4} />
      ) : (
        <IconOffline size={16} stroke={2.2} />
      )}
      {online ? t("net.online") : t("net.offline")}
    </span>
  );
}

type Step = "home" | "check";
type Mode = "voice" | "text";

export function ReportFlow({ unit }: { unit: PollingUnit }) {
  const recorder = useRecorder();
  const { start, stop, reset } = recorder;
  const items = useOutboxItems();
  const [step, setStep] = useState<Step>("home");
  const [mode, setMode] = useState<Mode>("voice");
  const [language, setLanguage] = useState<LanguageCode | null>(readLanguage);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [note, setNote] = useState("");
  const [text, setText] = useState("");
  const [saving, setSaving] = useState(false);
  const [notSaved, setNotSaved] = useState(false);
  const [playing, setPlaying] = useState(false);
  const audioRef = useRef<HTMLAudioElement>(null);

  function startRecording(): void {
    // Runs inside the tap: iPhone Safari refuses the microphone otherwise.
    setMode("voice");
    setStep("check");
    setPlaying(false);
    void start();
  }

  function chooseLanguage(code: LanguageCode | null): void {
    setLanguage(code);
    browserStore.set(LANGUAGE_KEY, code ?? "");
  }

  function typeInstead(): void {
    reset();
    setMode("text");
    setStep("check");
  }

  function goBack(): void {
    reset();
    setPlaying(false);
    setStep("home");
  }

  function recordAgain(): void {
    reset();
    setPlaying(false);
    void start();
  }

  function togglePlay(): void {
    const audio = audioRef.current;
    if (!audio) return;
    if (audio.paused) void audio.play();
    else audio.pause();
  }

  // On a desktop, the space bar starts and stops recording when no text
  // field or button has focus.
  const recorderState = recorder.state;
  useEffect(() => {
    function onKey(event: KeyboardEvent): void {
      if (event.code !== "Space" || event.repeat || pickerOpen) return;
      if (!window.matchMedia("(min-width: 900px)").matches) return;
      const target = event.target;
      if (
        target instanceof Element &&
        target.closest(
          "input, textarea, select, button, a, dialog, [contenteditable]",
        )
      )
        return;
      if (step === "home" && recorderState === "idle") {
        event.preventDefault();
        setMode("voice");
        setStep("check");
        void start();
      } else if (
        step === "check" &&
        mode === "voice" &&
        recorderState === "recording"
      ) {
        event.preventDefault();
        stop();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [step, mode, recorderState, pickerOpen, start, stop]);

  async function save(): Promise<void> {
    if (saving) return;
    const clip = recorder.recording;
    let draft: Draft;
    if (mode === "voice" && clip) {
      draft = {
        unit,
        input_mode: "voice",
        language_hint: language,
        text: note.trim() ? note.trim() : null,
        audio: { blob: clip.blob, mime: clip.mime, seconds: clip.seconds },
      };
    } else if (mode === "text" && text.trim()) {
      draft = {
        unit,
        input_mode: "text",
        language_hint: language,
        text: text.trim(),
        audio: null,
      };
    } else {
      return;
    }
    setSaving(true);
    setNotSaved(false);
    const item = await getOutbox().submit(draft);
    if (item.status === "failed" && item.error_code === "not_saved") {
      // Nothing was queued. Keep the draft on screen.
      setSaving(false);
      setNotSaved(true);
      return;
    }
    navigate("/reports");
  }

  const picker = pickerOpen ? (
    <LanguagePicker
      value={language}
      onChange={chooseLanguage}
      onClose={() => setPickerOpen(false)}
    />
  ) : null;

  if (step === "check") {
    return (
      <>
        <CheckStep
          unit={unit}
          mode={mode}
          recorder={recorder}
          language={language}
          note={note}
          text={text}
          saving={saving}
          notSaved={notSaved}
          playing={playing}
          audioRef={audioRef}
          onNote={setNote}
          onText={setText}
          onBack={goBack}
          onTogglePlay={togglePlay}
          onPlaying={setPlaying}
          onRecordAgain={recordAgain}
          onTypeInstead={typeInstead}
          onSave={() => void save()}
        />
        {picker}
      </>
    );
  }

  const recent = items.slice(0, 3);
  return (
    <div className="page page--wide">
      <header className="home-head narrow-only">
        <span className="brand">
          <Mark size={32} />
          <span className="brand__name">{t("app.name")}</span>
        </span>
        <OnlinePill />
      </header>

      <div className="home-grid">
        <section className="report-card" aria-labelledby="report-title">
          <Link to="/unit" className="unitrow">
            <span className="unitrow__tile">
              <IconPin size={22} />
            </span>
            <span className="unitrow__text">
              <span className="unitrow__label">{t("unit.label")}</span>
              <span className="unitrow__value">
                {/* Unit codes break at spaces only, never inside "L1-W1". */}
                <span className="unitrow__part">{unit.pu_id}</span> ·{" "}
                <span className="unitrow__part">{unit.ward}</span>
              </span>
            </span>
            <span className="unitrow__action">{t("unit.change")}</span>
          </Link>

          <div className="hero">
            <h1 id="report-title" className="hero__title">
              {t("report.title")}
            </h1>
            <p className="hero__intro">{t("report.intro")}</p>
            <button
              type="button"
              className="rec"
              aria-label={t("report.recordLabel")}
              onClick={startRecording}
            >
              <IconMic size={64} stroke={1.8} />
            </button>
            <p className="hero__cta narrow-only">{t("report.tap")}</p>
            <p className="hero__cta wide-only">{t("report.click")}</p>
            <p className="hero__hint narrow-only">{t("report.limit")}</p>
            <p className="hero__hint wide-only">{t("report.limitDesktop")}</p>
          </div>

          <div className="actions">
            <button
              type="button"
              className="rowbtn"
              aria-haspopup="dialog"
              onClick={() => setPickerOpen(true)}
            >
              <span>
                {t("language.prefix")} <strong>{languageName(language)}</strong>
              </span>
              <span className="rowbtn__action">{t("language.change")}</span>
            </button>
            <button
              type="button"
              className="btn btn--secondary"
              onClick={typeInstead}
            >
              <IconKeyboard size={20} />
              {t("report.type")}
            </button>
            <p className="privacy narrow-only">
              <IconLock size={14} stroke={2.2} />
              {t("report.privacy")}
            </p>
          </div>
        </section>

        <aside className="side-col wide-only">
          <section className="recent" aria-labelledby="recent-title">
            <h2 id="recent-title" className="recent__title">
              {t("reports.recent")}
            </h2>
            {recent.length === 0 ? (
              <p className="panel__text">{t("reports.none")}</p>
            ) : (
              <ul className="recent__list">
                {recent.map((item) => (
                  <li key={item.report_id} className="recent__item">
                    <span>
                      {kindLabel(item)}{" "}
                      <span className="muted">
                        · {formatTime(item.captured_at)}
                      </span>
                    </span>
                    <StatusChip status={item.status} />
                  </li>
                ))}
              </ul>
            )}
            <Link to="/reports" className="linkrow">
              {t("reports.all")}
              <IconChevron size={18} />
            </Link>
          </section>
          <p className="privacy privacy--wide">
            <IconLock size={18} />
            {t("report.privacy")}
          </p>
        </aside>
      </div>
      {picker}
    </div>
  );
}

interface CheckProps {
  unit: PollingUnit;
  mode: Mode;
  recorder: ReturnType<typeof useRecorder>;
  language: LanguageCode | null;
  note: string;
  text: string;
  saving: boolean;
  notSaved: boolean;
  playing: boolean;
  audioRef: React.RefObject<HTMLAudioElement | null>;
  onNote: (value: string) => void;
  onText: (value: string) => void;
  onBack: () => void;
  onTogglePlay: () => void;
  onPlaying: (value: boolean) => void;
  onRecordAgain: () => void;
  onTypeInstead: () => void;
  onSave: () => void;
}

function CheckStep(props: CheckProps) {
  const { unit, mode, recorder, language, saving, playing } = props;
  const state = recorder.state;
  const clip = recorder.recording;

  const problem =
    mode === "voice" &&
    (state === "denied" || state === "unsupported" || state === "failed");
  const recording = mode === "voice" && state === "recording";
  const waiting = mode === "voice" && state === "requesting";
  const recorded = mode === "voice" && state === "recorded" && clip !== null;
  const typing = mode === "text";

  const title = typing
    ? t("check.titleTyping")
    : recording
      ? t("check.titleRecording")
      : t("check.title");

  const canSave = recorded || (typing && props.text.trim().length > 0);

  return (
    <div className="page page--narrow">
      <header className="page__head page__head--back">
        <button
          type="button"
          className="iconbtn"
          aria-label={t("check.back")}
          onClick={props.onBack}
        >
          <IconBack size={24} />
        </button>
        <h1 className="page__title">{title}</h1>
      </header>

      <div className="page__body">
        <p className="context">
          <IconPin size={18} />
          {unitLabel(unit)}
        </p>

        {problem && <ProblemPanel state={state} {...props} />}

        {waiting && (
          <section className="clip" aria-label={t("check.clipLabel")}>
            <p role="status" className="panel__title">
              {t("check.waiting")}
            </p>
            <p className="panel__text">{t("check.waitingHelp")}</p>
          </section>
        )}

        {recording && (
          <section className="clip" aria-label={t("check.clipLabel")}>
            <div className="clip__row">
              <span role="status" className="live">
                <span className="live__dot" aria-hidden="true" />
                {t("check.recording")}
              </span>
              <span className="clip__time num">
                {formatClock(recorder.elapsed)}
              </span>
            </div>
            <Waveform live />
          </section>
        )}

        {recorded && clip && (
          <>
            <section className="clip" aria-label={t("check.clipLabel")}>
              <div className="clip__row">
                <button
                  type="button"
                  className="playbtn"
                  aria-label={playing ? t("check.pause") : t("check.play")}
                  onClick={props.onTogglePlay}
                >
                  {playing ? <IconPause size={24} /> : <IconPlay size={24} />}
                </button>
                <Waveform live={false} />
                <span className="clip__time num">
                  {formatClock(clip.seconds)}
                </span>
                <audio
                  ref={props.audioRef}
                  src={clip.url}
                  preload="auto"
                  onPlay={() => props.onPlaying(true)}
                  onPause={() => props.onPlaying(false)}
                  onEnded={() => props.onPlaying(false)}
                />
              </div>
              <div className="clip__row clip__row--spread">
                <span className="muted">
                  {language ? (
                    <>
                      {t("check.spokenIn")}{" "}
                      <strong>{languageName(language)}</strong>
                    </>
                  ) : null}
                </span>
                <button
                  type="button"
                  className="textbtn"
                  onClick={props.onRecordAgain}
                >
                  {t("check.recordAgain")}
                </button>
              </div>
            </section>
            {recorder.hitLimit && (
              <p role="status" className="banner banner--info">
                {t("check.limitHit")}
              </p>
            )}
            <div className="field">
              <label
                htmlFor="note"
                className="field__label field__label--strong"
              >
                {t("check.noteLabel")}{" "}
                <span className="muted">{t("check.optional")}</span>
              </label>
              <textarea
                id="note"
                className="textarea"
                rows={3}
                maxLength={MAX_TEXT_CHARS}
                autoComplete="off"
                placeholder={t("check.notePlaceholder")}
                value={props.note}
                onChange={(event) => props.onNote(event.target.value)}
              />
            </div>
          </>
        )}

        {typing && (
          <div className="field field--grow">
            <label
              htmlFor="report-text"
              className="field__label field__label--strong"
            >
              {t("check.textLabel")}
            </label>
            <textarea
              id="report-text"
              className="textarea textarea--tall"
              rows={8}
              maxLength={MAX_TEXT_CHARS}
              autoComplete="off"
              placeholder={t("check.textPlaceholder")}
              value={props.text}
              onChange={(event) => props.onText(event.target.value)}
            />
            <p className="counter">
              {t("check.counter", {
                count: props.text.length,
                max: MAX_TEXT_CHARS,
              })}
            </p>
          </div>
        )}

        <div className="stack-end">
          {recording ? (
            <button
              type="button"
              className="btn btn--primary"
              onClick={recorder.stop}
            >
              <IconStop size={22} />
              {t("check.stop")}
            </button>
          ) : (
            !problem &&
            !waiting && (
              <>
                {props.notSaved && (
                  <p role="alert" className="banner banner--alert">
                    {t("check.notSaved")}
                  </p>
                )}
                <button
                  type="button"
                  className="btn btn--primary"
                  disabled={!canSave || saving}
                  onClick={props.onSave}
                >
                  {saving ? t("check.saving") : t("check.save")}
                </button>
                <p className="hint">
                  <IconShield size={18} />
                  <span>{t("check.saveHint")}</span>
                </p>
              </>
            )
          )}
        </div>
      </div>
    </div>
  );
}

function ProblemPanel({
  state,
  recorder,
  onTypeInstead,
}: CheckProps & { state: string }) {
  const title =
    state === "denied"
      ? t("mic.deniedTitle")
      : state === "unsupported"
        ? t("mic.unsupportedTitle")
        : t("mic.failedTitle");
  return (
    <section className="panel" role="alert">
      <p className="panel__title">{title}</p>
      {state === "denied" && (
        <>
          <p className="panel__text">{t("mic.deniedIntro")}</p>
          <ol className="steps">
            <li>{t("mic.step1")}</li>
            <li>{t("mic.step2")}</li>
            <li>{t("mic.step3")}</li>
          </ol>
        </>
      )}
      {state === "unsupported" && (
        <p className="panel__text">{t("mic.unsupportedHelp")}</p>
      )}
      {state === "failed" && (
        <p className="panel__text">{t("mic.failedHelp")}</p>
      )}
      <div className="panel__actions">
        {state !== "unsupported" && (
          <button
            type="button"
            className="btn btn--secondary"
            onClick={() => {
              recorder.reset();
              void recorder.start();
            }}
          >
            {t("mic.retry")}
          </button>
        )}
        <button
          type="button"
          className="btn btn--primary"
          onClick={onTypeInstead}
        >
          <IconKeyboard size={22} />
          {t("mic.typeInstead")}
        </button>
      </div>
    </section>
  );
}
