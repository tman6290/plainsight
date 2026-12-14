import { createContext, useContext } from "react";
import type { SessionInfo } from "@plainsight/shared";

/** The signed-in coordinator. Held in memory only; a reload asks the server again. */
export interface SessionValue {
  session: SessionInfo;
  /** Any call that comes back 401 ends here: the sign-in screen with the "session ended" note. */
  expire: () => void;
  signOut: () => void;
}

export const SessionContext = createContext<SessionValue | null>(null);

export function useSession(): SessionValue {
  const value = useContext(SessionContext);
  if (value === null) throw new Error("useSession needs a signed-in session");
  return value;
}
