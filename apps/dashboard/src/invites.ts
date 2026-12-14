import qrcode from "qrcode-generator";

/** "9F3A…D04E": the first and last four hex characters, upper case. */
export function shortDeviceId(deviceId: string): string {
  if (deviceId.length <= 8) return deviceId.toUpperCase();
  return `${deviceId.slice(0, 4)}…${deviceId.slice(-4)}`.toUpperCase();
}

/** "…K7Q2": only the end of an invite code ever shows on screen. */
export function shortInviteCode(code: string): string {
  return `…${code.slice(-4)}`;
}

interface LocationParts {
  origin: string;
  protocol: string;
  hostname: string;
  port: string;
}

/**
 * Where observers open the invite. A configured origin wins. Otherwise the
 * dev dashboard (port 5174) points at the dev observer app (port 5173) on the
 * same host, and any other host serves both apps from one origin.
 */
export function observerOrigin(
  configured: string | undefined,
  location: LocationParts,
): string {
  const value = (configured ?? "").trim().replace(/\/+$/, "");
  if (value !== "") return value;
  if (location.port === "5174") {
    return `${location.protocol}//${location.hostname}:5173`;
  }
  return location.origin;
}

/** The code sits in the fragment, so it never reaches a server log. */
export function inviteLink(origin: string, code: string): string {
  return `${origin}/join#${code}`;
}

/**
 * One SVG path for the dark modules, with a quiet zone around them. Each run
 * of dark modules in a row becomes one rectangle.
 */
export function modulesToPath(
  rows: readonly (readonly boolean[])[],
  quietZone: number,
): string {
  const parts: string[] = [];
  rows.forEach((row, y) => {
    let x = 0;
    while (x < row.length) {
      if (row[x] !== true) {
        x += 1;
        continue;
      }
      let end = x;
      while (end < row.length && row[end] === true) end += 1;
      parts.push(
        `M${x + quietZone} ${y + quietZone}h${end - x}v1h-${end - x}z`,
      );
      x = end;
    }
  });
  return parts.join("");
}

export interface QrShape {
  /** Width and height of the square view box, quiet zone included. */
  size: number;
  path: string;
}

export const QUIET_ZONE = 4;

/** Error correction M, type number chosen automatically. */
export function buildQr(text: string): QrShape {
  const qr = qrcode(0, "M");
  qr.addData(text);
  qr.make();
  const count = qr.getModuleCount();
  const rows: boolean[][] = [];
  for (let y = 0; y < count; y += 1) {
    const row: boolean[] = [];
    for (let x = 0; x < count; x += 1) row.push(qr.isDark(y, x));
    rows.push(row);
  }
  return {
    size: count + 2 * QUIET_ZONE,
    path: modulesToPath(rows, QUIET_ZONE),
  };
}
