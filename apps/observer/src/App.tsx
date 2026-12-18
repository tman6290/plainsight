import { useEffect, useRef } from "react";
import { IconAlert, IconList, IconMic } from "./components/icons.js";
import { Link } from "./components/Link.js";
import { Mark } from "./components/Mark.js";
import { useOnline } from "./hooks.js";
import { t } from "./i18n/index.js";
import { useDeviceState } from "./lib/device.js";
import { getOutbox, useOutboxItems } from "./lib/outbox.js";
import { getChosenUnit } from "./lib/pollingUnits.js";
import { applyUpdate, useUpdateReady } from "./lib/pwa.js";
import { syncReviewStatus } from "./lib/reviewStatus.js";
import { syncTrust, useCheckpointWarning } from "./lib/trust.js";
import { navigate, usePath, type Route } from "./router.js";
import { JoinScreen } from "./screens/JoinScreen.js";
import { ReceiptScreen } from "./screens/ReceiptScreen.js";
import { ReportFlow } from "./screens/ReportFlow.js";
import { ReportsScreen } from "./screens/ReportsScreen.js";
import { UnitScreen } from "./screens/UnitScreen.js";
import { VerifyScreen } from "./screens/VerifyScreen.js";

/** How often an open app asks for its reports' outcomes. */
const STATUS_POLL_MS = 2 * 60_000;

function NavItems({ path }: { path: Route }) {
  return (
    <>
      <Link to="/" current={path === "/"} className="nav__item">
        <IconMic size={22} />
        {t("nav.report")}
      </Link>
      <Link to="/reports" current={path === "/reports"} className="nav__item">
        <IconList size={22} />
        {t("nav.reports")}
      </Link>
    </>
  );
}

/**
 * Keeps the server's keys and checkpoints on the phone (S4.8): at start, when
 * the network returns, and each time one more report is confirmed. Shows a
 * warning if a new checkpoint ever contradicts a kept one.
 */
function TrustSync({ online }: { online: boolean }) {
  const sent = useOutboxItems().filter((item) => item.status === "sent").length;
  const warning = useCheckpointWarning();
  const device = useDeviceState();
  const signer = device.status === "ready" ? device.device : null;
  useEffect(() => {
    if (online) void syncTrust();
  }, [online, sent]);
  // The coordinator's outcome for each report (S3.9): at start, when the
  // network returns, after each confirmed report, and every few minutes.
  useEffect(() => {
    if (!online || signer === null || sent === 0) return undefined;
    const sync = (): void => {
      if (document.visibilityState === "visible") void syncReviewStatus(signer);
    };
    sync();
    const timer = window.setInterval(sync, STATUS_POLL_MS);
    document.addEventListener("visibilitychange", sync);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", sync);
    };
  }, [online, sent, signer]);
  if (!warning) return null;
  return (
    <div role="alert" className="banner banner--alert banner--update">
      <IconAlert size={22} />
      <span>{t("trust.warning")}</span>
    </div>
  );
}

export function App() {
  const path = usePath();
  const online = useOnline();
  const device = useDeviceState();
  const updateReady = useUpdateReady();
  const enrolled = device.status === "ready";
  const unit = getChosenUnit();
  const mainRef = useRef<HTMLElement>(null);
  const lastPath = useRef(path);

  // No unit chosen yet: choose one first.
  useEffect(() => {
    if (enrolled && path === "/" && !unit) navigate("/unit", true);
  }, [enrolled, path, unit]);

  // An enrolled phone sends its queue: at start, when the network returns,
  // and when the app comes to the front.
  useEffect(() => {
    if (enrolled) getOutbox();
  }, [enrolled]);

  // A new screen starts at the top, with focus on the content.
  useEffect(() => {
    if (lastPath.current === path) return;
    lastPath.current = path;
    window.scrollTo(0, 0);
    mainRef.current?.focus({ preventScroll: true });
  }, [path]);

  const updateBanner = updateReady ? (
    <div role="status" className="banner banner--info banner--update">
      <span>{t("update.ready")}</span>
      <button
        type="button"
        className="btn btn--secondary btn--small"
        onClick={applyUpdate}
      >
        {t("update.apply")}
      </button>
    </div>
  ) : null;

  // The stored key is still loading: an empty frame for a moment.
  if (device.status === "loading") {
    return (
      <div className="app">
        <div className="ps-band" aria-hidden="true" />
      </div>
    );
  }
  // The verify page is public: it needs no invite and no key.
  if (path === "/verify") {
    return (
      <div className="app">
        <div className="ps-band" aria-hidden="true" />
        <main ref={mainRef} tabIndex={-1} className="main">
          <VerifyScreen />
        </main>
      </div>
    );
  }
  // No key yet, or a visit to the invite link: the join screen, alone.
  if (!enrolled || path === "/join") {
    return (
      <div className="app">
        {updateBanner}
        <main ref={mainRef} tabIndex={-1} className="main">
          <JoinScreen device={device} />
        </main>
      </div>
    );
  }

  let screen = null;
  if (path === "/unit") screen = <UnitScreen hasChosen={unit !== null} />;
  else if (path === "/reports") screen = <ReportsScreen />;
  else if (path === "/receipt") screen = <ReceiptScreen />;
  else if (unit) screen = <ReportFlow unit={unit} />;

  return (
    <div className="app">
      <div className="ps-band" aria-hidden="true" />
      <div className="app__body">
        {/* The banner landmark: an aside here would duplicate the one beside the report (axe landmark-unique). */}
        <header className="sidebar ps-weave">
          <span className="brand brand--light">
            <Mark size={34} light />
            <span className="brand__name">{t("app.name")}</span>
          </span>
          <nav aria-label={t("nav.main")} className="sidebar__nav">
            <NavItems path={path} />
          </nav>
          <span
            role="status"
            className={
              online
                ? "sidebar__status"
                : "sidebar__status sidebar__status--off"
            }
          >
            {online ? t("net.online") : t("net.offline")}
          </span>
        </header>
        <main ref={mainRef} tabIndex={-1} className="main">
          {updateBanner}
          <TrustSync online={online} />
          {screen}
        </main>
      </div>
      {path !== "/unit" && path !== "/receipt" && (
        <nav aria-label={t("nav.main")} className="tabbar">
          <NavItems path={path} />
        </nav>
      )}
    </div>
  );
}
