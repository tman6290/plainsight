import { useRef, useState, type FormEvent } from "react";
import { APP_NAME, type SessionInfo } from "@plainsight/shared";
import { signIn } from "../api.js";
import { ApiRequestError } from "../errors.js";
import { messages } from "../messages.js";
import { AppMark } from "./AppMark.js";

export type SignInNotice = "expired" | "offline";

interface SignInProps {
  /** Why the coordinator is back here, when it was not their own choice. */
  notice: SignInNotice | null;
  onSignedIn: (session: SessionInfo) => void;
}

type FormError = "missing" | "invalid" | "tooMany" | "offline" | "failed";

function errorText(error: FormError): string {
  switch (error) {
    case "missing":
      return messages.signInMissing;
    case "invalid":
      return messages.signInInvalid;
    case "tooMany":
      return messages.signInTooMany;
    case "offline":
      return messages.signInOffline;
    case "failed":
      return messages.signInFailed;
  }
}

function classify(error: unknown): FormError {
  if (!(error instanceof ApiRequestError)) return "failed";
  if (error.status === null) {
    return error.code === "invalid_response" ? "failed" : "offline";
  }
  if (error.status === 401) return "invalid";
  if (error.status === 429) return "tooMany";
  return "failed";
}

export function SignIn({ notice, onSignedIn }: SignInProps) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [shown, setShown] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<FormError | null>(null);
  const passwordInput = useRef<HTMLInputElement | null>(null);

  const submit = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    if (pending) return;
    if (username.trim() === "" || password === "") {
      setError("missing");
      return;
    }
    setPending(true);
    setError(null);
    try {
      onSignedIn(await signIn(username.trim(), password));
    } catch (failure) {
      setError(classify(failure));
      setPassword("");
      setPending(false);
      passwordInput.current?.focus();
    }
  };

  const noticeText =
    notice === "expired"
      ? messages.sessionExpired
      : notice === "offline"
        ? messages.signInOffline
        : "";

  return (
    <div className="signin">
      <div className="ps-band signin__band" aria-hidden="true" />
      <div className="signin__body">
        <section className="signin__hero ps-weave">
          <div className="brand">
            <AppMark size={44} />
            <span className="brand__name brand__name--hero">{APP_NAME}</span>
          </div>
          <div className="signin__pitch">
            <h1 className="signin__title">{messages.heroTitle}</h1>
            <p className="signin__lede">{messages.heroBody}</p>
          </div>
          <p className="signin__fine">{messages.heroNote}</p>
        </section>

        <main className="signin__panel">
          <form className="signin__form" onSubmit={(e) => void submit(e)}>
            <div className="signin__intro">
              <h2 className="signin__heading">{messages.signInTitle}</h2>
              <p className="signin__sub">{messages.signInIntro}</p>
            </div>

            <div className="notice-slot" role="status">
              {noticeText !== "" && error === null && (
                <p className="notice">{noticeText}</p>
              )}
            </div>

            <div className="field">
              <label className="field__label" htmlFor="username">
                {messages.username}
              </label>
              <input
                id="username"
                className="input"
                type="text"
                autoComplete="username"
                autoCapitalize="none"
                spellCheck={false}
                value={username}
                aria-invalid={error === "invalid" || error === "missing"}
                onChange={(e) => setUsername(e.target.value)}
              />
            </div>

            <div className="field">
              <label className="field__label" htmlFor="password">
                {messages.password}
              </label>
              <div className="input-group">
                <input
                  id="password"
                  ref={passwordInput}
                  className="input-group__input"
                  type={shown ? "text" : "password"}
                  autoComplete="current-password"
                  value={password}
                  aria-invalid={error === "invalid" || error === "missing"}
                  onChange={(e) => setPassword(e.target.value)}
                />
                <button
                  type="button"
                  className="input-group__toggle"
                  aria-pressed={shown}
                  aria-label={
                    shown
                      ? messages.hidePasswordLabel
                      : messages.showPasswordLabel
                  }
                  onClick={() => setShown((value) => !value)}
                >
                  {shown ? messages.hidePassword : messages.showPassword}
                </button>
              </div>
            </div>

            <div className="alert-slot">
              {error !== null && (
                <p className="form-error" role="alert">
                  {errorText(error)}
                </p>
              )}
            </div>

            <button type="submit" className="btn-primary" disabled={pending}>
              {pending ? messages.signingIn : messages.signIn}
            </button>

            <p className="signin__note">
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <rect x="3" y="11" width="18" height="11" rx="2" />
                <path d="M7 11V7a5 5 0 0 1 10 0v4" />
              </svg>
              <span>{messages.signInNote}</span>
            </p>
          </form>
        </main>
      </div>
    </div>
  );
}
