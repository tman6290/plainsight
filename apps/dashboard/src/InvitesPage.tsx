import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { DeviceInfo, NewInvites } from "@plainsight/shared";
import { createInvites, fetchDevices, revokeDevice } from "./api.js";
import { Layout } from "./components/Layout.js";
import { QrCode } from "./components/QrCode.js";
import { RevokeDialog } from "./components/RevokeDialog.js";
import type { NavProps } from "./components/Sidebar.js";
import { ApiRequestError } from "./errors.js";
import { formatDayTime, formatReceived } from "./format.js";
import {
  inviteLink,
  observerOrigin,
  shortDeviceId,
  shortInviteCode,
} from "./invites.js";
import { messages } from "./messages.js";
import { useSession } from "./session.js";

export type NewInvite = NewInvites["invites"][number];

interface InvitesPageProps extends NavProps {
  /** Codes from this sign-in. Memory only: a reload or a sign-out drops them. */
  invites: readonly NewInvite[];
  /** Called with each new batch; the owner adds it to the codes it holds. */
  onInvites: (batch: readonly NewInvite[]) => void;
}

const MAX_COUNT = 50;

function CheckIcon() {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="3"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="m5 12 5 5 9-10" />
    </svg>
  );
}

function DashIcon() {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="3"
      strokeLinecap="round"
      aria-hidden="true"
    >
      <path d="M6 12h12" />
    </svg>
  );
}

type DevicesState =
  | { kind: "loading" }
  | { kind: "failed" }
  | { kind: "ready"; devices: readonly DeviceInfo[]; inviteTtlHours: number };

/** Load the device list once; "Try again" loads it again. A 401 sends the coordinator to sign in. */
function useDevices(enabled: boolean, onUnauthorised: () => void) {
  const [state, setState] = useState<DevicesState>({ kind: "loading" });
  const [attempt, setAttempt] = useState(0);
  const unauthorised = useRef(onUnauthorised);
  unauthorised.current = onUnauthorised;

  useEffect(() => {
    if (!enabled) return undefined;
    const own = new AbortController();
    setState({ kind: "loading" });
    fetchDevices(own.signal).then(
      (list) => {
        if (!own.signal.aborted) setState({ kind: "ready", ...list });
      },
      (error: unknown) => {
        if (own.signal.aborted) return;
        if (error instanceof ApiRequestError && error.status === 401) {
          unauthorised.current();
          return;
        }
        setState({ kind: "failed" });
      },
    );
    return () => own.abort();
  }, [enabled, attempt]);

  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  const replace = useCallback((device: DeviceInfo) => {
    setState((prev) =>
      prev.kind === "ready"
        ? {
            ...prev,
            devices: prev.devices.map((item) =>
              item.device_id === device.device_id ? device : item,
            ),
          }
        : prev,
    );
  }, []);
  return { state, retry, replace };
}

function CreateInvites({
  onInvites,
  inviteTtlHours,
}: {
  onInvites: (batch: readonly NewInvite[]) => void;
  /** Null until the server has said. */
  inviteTtlHours: number | null;
}) {
  const { session, expire } = useSession();
  const [count, setCount] = useState("5");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const parsed = Number(count);
  const valid =
    count.trim() !== "" &&
    Number.isInteger(parsed) &&
    parsed >= 1 &&
    parsed <= MAX_COUNT;

  const submit = async (): Promise<void> => {
    if (pending) return;
    if (!valid) {
      setError(messages.countHint);
      return;
    }
    setPending(true);
    setError(null);
    try {
      const result = await createInvites(session.csrf_token, parsed);
      onInvites(result.invites);
    } catch (failure) {
      if (failure instanceof ApiRequestError && failure.status === 401) {
        expire();
        return;
      }
      setError(
        failure instanceof ApiRequestError && failure.status === 403
          ? messages.adminOnlyAction
          : messages.createFailed,
      );
    } finally {
      setPending(false);
    }
  };

  return (
    <section className="card no-print" aria-labelledby="create-title">
      <h2 id="create-title" className="card__title">
        {messages.createInvitesTitle}
      </h2>
      <form
        className="create-form"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        <div className="field field--count">
          <label className="field__label field__label--plain" htmlFor="count">
            {messages.observersLabel}
          </label>
          <input
            id="count"
            className="input"
            type="number"
            inputMode="numeric"
            min={1}
            max={MAX_COUNT}
            step={1}
            value={count}
            aria-describedby="count-hint"
            aria-invalid={error === messages.countHint}
            onChange={(event) => setCount(event.target.value)}
          />
        </div>
        <div className="field">
          <span className="field__label field__label--plain">
            {messages.expiryLabel}
          </span>
          <p className="fixed-value">
            {inviteTtlHours === null
              ? "…"
              : messages.expiryValue(inviteTtlHours)}
          </p>
        </div>
        <button
          type="submit"
          className="btn-primary btn-primary--inline"
          disabled={pending}
        >
          {pending
            ? messages.creatingInvites
            : valid
              ? messages.createInvites(parsed)
              : messages.createInvitesGeneric}
        </button>
      </form>
      <p id="count-hint" className="meta">
        {messages.inviteNote}
      </p>
      <div className="alert-slot">
        {error !== null && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
      </div>
    </section>
  );
}

function NewInvitesCard({ invites }: { invites: readonly NewInvite[] }) {
  const [copied, setCopied] = useState("");
  const origin = useMemo(
    () => observerOrigin(import.meta.env.VITE_OBSERVER_ORIGIN, window.location),
    [],
  );

  const copy = async (invite: NewInvite): Promise<void> => {
    const short = shortInviteCode(invite.code);
    try {
      await navigator.clipboard.writeText(inviteLink(origin, invite.code));
      setCopied(messages.linkCopied(short));
    } catch {
      setCopied(messages.copyFailed);
    }
  };

  return (
    <section className="card invites-new" aria-labelledby="new-title">
      <div className="card__head no-print">
        <h2 id="new-title" className="card__title">
          {messages.newInvitesTitle}{" "}
          <span className="meta meta--plain">{messages.shownOnce}</span>
        </h2>
        <button
          type="button"
          className="btn-secondary"
          onClick={() => window.print()}
        >
          {messages.printAll}
        </button>
      </div>
      <p className="meta">{messages.invitesGone}</p>
      <ul className="invite-grid">
        {invites.map((invite) => {
          const short = shortInviteCode(invite.code);
          const link = inviteLink(origin, invite.code);
          return (
            <li key={invite.code} className="invite">
              <QrCode text={link} label={messages.qrLabel(short)} />
              <div className="invite__info">
                <strong className="invite__code">{short}</strong>
                <span className="meta">
                  {messages.expires(formatDayTime(invite.expires_at))}
                </span>
                <span className="invite__link print-only">{link}</span>
                <button
                  type="button"
                  className="btn-secondary invite__copy no-print"
                  aria-label={messages.copyLinkLabel(short)}
                  onClick={() => void copy(invite)}
                >
                  {messages.copyLink}
                </button>
              </div>
            </li>
          );
        })}
      </ul>
      <div className="no-print" role="status">
        {copied !== "" && <p className="meta">{copied}</p>}
      </div>
    </section>
  );
}

function deviceDetails(device: DeviceInfo): string {
  const parts = [messages.enrolled(formatDayTime(device.enrolled_at))];
  parts.push(messages.reportCount(device.report_count));
  if (device.revoked_at !== null) {
    parts.push(
      messages.revokedOn(formatDayTime(device.revoked_at), device.revoked_by),
    );
  } else if (device.last_report_at !== null) {
    parts.push(
      messages.lastReport(
        formatReceived(device.last_report_at, device.enrolled_at),
      ),
    );
  } else {
    parts.push(messages.noReportsYet);
  }
  return parts.join(" · ");
}

function DevicesCard({
  devicesHook,
}: {
  devicesHook: ReturnType<typeof useDevices>;
}) {
  const { session, expire } = useSession();
  const { state, retry, replace } = devicesHook;
  const [target, setTarget] = useState<DeviceInfo | null>(null);
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  const [done, setDone] = useState("");
  const heading = useRef<HTMLHeadingElement | null>(null);
  const focusHeading = useRef(false);

  useEffect(() => {
    if (target === null && focusHeading.current) {
      focusHeading.current = false;
      heading.current?.focus();
    }
  }, [target]);

  const confirm = async (): Promise<void> => {
    if (target === null || pending) return;
    setPending(true);
    setFailed(false);
    try {
      const device = await revokeDevice(session.csrf_token, target.device_id);
      replace(device);
      setDone(messages.revokeDone(shortDeviceId(device.device_id)));
      focusHeading.current = true;
      setTarget(null);
    } catch (error) {
      if (error instanceof ApiRequestError && error.status === 401) {
        expire();
        return;
      }
      setFailed(true);
    } finally {
      setPending(false);
    }
  };

  const devices = state.kind === "ready" ? state.devices : [];

  return (
    <section
      className="card card--flush no-print"
      aria-labelledby="devices-title"
    >
      <h2
        id="devices-title"
        ref={heading}
        tabIndex={-1}
        className="card__title card__title--spaced"
      >
        {messages.devicesTitle}{" "}
        {state.kind === "ready" && (
          <span className="meta meta--plain">
            {messages.devicesEnrolled(devices.length)}
          </span>
        )}
      </h2>

      {state.kind === "loading" && (
        <p className="meta" role="status">
          {messages.devicesLoading}
        </p>
      )}

      {state.kind === "failed" && (
        <div className="stack" role="alert">
          <p className="panel__title">{messages.devicesFailed}</p>
          <button type="button" className="btn-secondary" onClick={retry}>
            {messages.tryAgain}
          </button>
        </div>
      )}

      {state.kind === "ready" && devices.length === 0 && (
        <p className="panel panel--quiet panel--flat">
          {messages.devicesEmpty}
        </p>
      )}

      {devices.length > 0 && (
        <ul className="devices">
          {devices.map((device) => {
            const label = shortDeviceId(device.device_id);
            const active = device.revoked_at === null;
            return (
              <li key={device.device_id} className="device">
                <span className="device__main">
                  <strong className="device__id">{label}</strong>
                  <span className="meta">{deviceDetails(device)}</span>
                </span>
                {active ? (
                  <span className="chip chip--green">
                    <CheckIcon />
                    {messages.active}
                  </span>
                ) : (
                  <span className="chip chip--neutral">
                    <DashIcon />
                    {messages.revoked}
                  </span>
                )}
                {active ? (
                  <button
                    type="button"
                    className="btn-caution btn-caution--outline"
                    aria-label={messages.revokeLabel(label)}
                    onClick={() => {
                      setFailed(false);
                      setTarget(device);
                    }}
                  >
                    {messages.revoke}
                  </button>
                ) : (
                  <span className="device__spacer" aria-hidden="true" />
                )}
              </li>
            );
          })}
        </ul>
      )}

      <div role="status" className="notice-slot">
        {done !== "" && <p className="meta">{done}</p>}
      </div>
      <p className="meta device-note">{messages.revokeNote}</p>

      {target !== null && (
        <RevokeDialog
          deviceLabel={shortDeviceId(target.device_id)}
          pending={pending}
          error={failed}
          onCancel={() => setTarget(null)}
          onConfirm={() => void confirm()}
        />
      )}
    </section>
  );
}

/** One fetch of the device list serves both cards. */
function AdminCards({
  invites,
  onInvites,
}: Pick<InvitesPageProps, "invites" | "onInvites">) {
  const { expire } = useSession();
  const devicesHook = useDevices(true, expire);
  const ttl =
    devicesHook.state.kind === "ready"
      ? devicesHook.state.inviteTtlHours
      : null;
  return (
    <>
      <CreateInvites onInvites={onInvites} inviteTtlHours={ttl} />
      {invites.length > 0 && <NewInvitesCard invites={invites} />}
      <DevicesCard devicesHook={devicesHook} />
    </>
  );
}

export function InvitesPage({ invites, onInvites, ...nav }: InvitesPageProps) {
  const { session } = useSession();
  const isAdmin = session.coordinator.role === "admin";

  return (
    <Layout total={null} {...nav}>
      <header className="page-head no-print">
        <h1 className="page-head__title">{messages.invitesTitle}</h1>
        <p className="page-head__sub">{messages.invitesSub}</p>
      </header>

      {!isAdmin && (
        <div className="panel no-print" role="status">
          <p className="panel__title">{messages.adminOnlyTitle}</p>
          <p>{messages.adminOnlyBody}</p>
        </div>
      )}

      {isAdmin && <AdminCards invites={invites} onInvites={onInvites} />}
    </Layout>
  );
}
