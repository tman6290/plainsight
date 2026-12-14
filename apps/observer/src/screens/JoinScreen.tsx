import { useEffect, useId, useState } from "react";
import { INVITE_CODE_PATTERN } from "@plainsight/shared";
import {
  IconAlert,
  IconNoPerson,
  IconNoPin,
  IconShield,
} from "../components/icons.js";
import { Mark } from "../components/Mark.js";
import { t } from "../i18n/index.js";
import {
  enrolWithInvite,
  isAppleMobile,
  type DeviceState,
  type EnrolOutcome,
} from "../lib/device.js";
import { navigate } from "../router.js";

// Join by invite (design: observer-01-join). The invite code arrives in the
// URL fragment, which no server sees, and leaves the address bar as soon as
// the page has read it (S1.3). The code stays in memory only.

let codeFromLink: string | null = null;

/** Letters and digits only, upper case: what a person may paste or type. */
function tidyCode(raw: string): string {
  return raw.replace(/[^0-9a-zA-Z]/g, "").toUpperCase();
}

/** Reads the code from the fragment once and strips it from the address bar. */
function takeCodeFromLink(): string | null {
  if (location.pathname === "/join" && location.hash.length > 1) {
    const code = tidyCode(decodeURIComponent(location.hash.slice(1)));
    history.replaceState(null, "", "/join");
    codeFromLink = INVITE_CODE_PATTERN.test(code) ? code : "";
  }
  return codeFromLink;
}

type Failure = Exclude<EnrolOutcome, { ok: true }>["reason"];

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="join">
      <header className="join__hero ps-weave">
        <span className="brand brand--light">
          <Mark size={44} light />
          <span className="brand__name join__brand">{t("app.name")}</span>
        </span>
        <h1 className="join__headline">{t("join.headline")}</h1>
      </header>
      <div className="ps-band" aria-hidden="true" />
      <div className="join__body">{children}</div>
    </div>
  );
}

export function JoinScreen({ device }: { device: DeviceState }) {
  const [linkCode] = useState(takeCodeFromLink);
  const [typed, setTyped] = useState("");
  const [working, setWorking] = useState(false);
  const [failure, setFailure] = useState<Failure | null>(null);
  /** Set after a successful setup where the browser refused to keep storage. */
  const [storageNote, setStorageNote] = useState(false);
  const fieldId = useId();

  // A stale /join in the address bar after setup: nothing to do here.
  useEffect(() => {
    if (device.status === "ready" && !storageNote && linkCode === null)
      navigate("/", true);
  }, [device.status, storageNote, linkCode]);

  if (device.status === "unsupported") {
    return (
      <Shell>
        <div className="panel" role="alert">
          <p className="panel__title">{t("join.unsupportedTitle")}</p>
          <p className="panel__text">
            {t(`join.unsupported.${device.reason}`)}
          </p>
        </div>
      </Shell>
    );
  }

  if (storageNote) {
    return (
      <Shell>
        <div className="panel" role="status">
          <p className="panel__title">{t("join.doneTitle")}</p>
          <p className="panel__text">{t("join.storageRefused")}</p>
        </div>
        <div className="stack-end">
          <button
            type="button"
            className="btn btn--primary"
            onClick={() => navigate("/", true)}
          >
            {t("join.continue")}
          </button>
        </div>
      </Shell>
    );
  }

  if (device.status === "ready") {
    return (
      <Shell>
        <div className="panel" role="status">
          <p className="panel__title">{t("join.alreadyTitle")}</p>
          <p className="panel__text">{t("join.alreadyHelp")}</p>
        </div>
        <div className="stack-end">
          <button
            type="button"
            className="btn btn--primary"
            onClick={() => navigate("/", true)}
          >
            {t("join.continue")}
          </button>
        </div>
      </Shell>
    );
  }

  const code = linkCode ? linkCode : tidyCode(typed);
  const codeOk = INVITE_CODE_PATTERN.test(code);
  // One clear message and no retry loop: a refused invite cannot work later.
  const dead = failure === "invite" || linkCode === "";

  async function setUp(): Promise<void> {
    if (working || !codeOk) return;
    setWorking(true);
    setFailure(null);
    const outcome = await enrolWithInvite(code);
    setWorking(false);
    if (!outcome.ok) {
      setFailure(outcome.reason);
      return;
    }
    if (outcome.persisted === false) setStorageNote(true);
    else navigate("/", true);
  }

  return (
    <Shell>
      <p className="join__intro">{t("join.intro")}</p>
      <ul className="join__points">
        <li className="join__point">
          <span className="join__tile">
            <IconNoPerson size={22} />
          </span>
          <span>
            <strong>{t("join.point1Title")}</strong> {t("join.point1Text")}
          </span>
        </li>
        <li className="join__point">
          <span className="join__tile">
            <IconNoPin size={22} />
          </span>
          <span>
            <strong>{t("join.point2Title")}</strong> {t("join.point2Text")}
          </span>
        </li>
        <li className="join__point">
          <span className="join__tile">
            <IconShield size={22} />
          </span>
          <span>
            <strong>{t("join.point3Title")}</strong> {t("join.point3Text")}
          </span>
        </li>
      </ul>

      <div className="stack-end">
        {dead && (
          <div className="banner banner--alert" role="alert">
            <IconAlert size={22} />
            <span>{t("join.inviteDead")}</span>
          </div>
        )}
        {failure !== null && failure !== "invite" && (
          <div className="banner banner--offline" role="alert">
            <IconAlert size={22} />
            <span>{t(`join.failed.${failure}`)}</span>
          </div>
        )}
        {!linkCode && failure !== "invite" && (
          <div className="field">
            <label
              htmlFor={fieldId}
              className="field__label field__label--strong"
            >
              {t("join.codeLabel")}
            </label>
            <input
              id={fieldId}
              className="search__input join__code"
              value={typed}
              onChange={(event) => setTyped(event.target.value)}
              autoComplete="off"
              autoCapitalize="characters"
              autoCorrect="off"
              spellCheck={false}
              inputMode="text"
            />
            <span className="field__label">{t("join.codeHelp")}</span>
          </div>
        )}
        {!(dead && linkCode !== null) && (
          <button
            type="button"
            className="btn btn--primary"
            disabled={!codeOk || working}
            onClick={() => void setUp()}
          >
            {working ? t("join.working") : t("join.setUp")}
          </button>
        )}
        <p className="fine">
          {codeOk
            ? t("join.inviteNote", { tail: code.slice(-4) })
            : t("join.inviteNoteNone")}
          {isAppleMobile() ? ` ${t("join.iphone")}` : ""}
        </p>
      </div>
    </Shell>
  );
}
