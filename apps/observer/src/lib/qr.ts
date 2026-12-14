import qrcode from "qrcode-generator";

// A QR code as one SVG path: no image, no data URL and no inline style, so
// the Content Security Policy needs no exception (S7.1). The receipt screen
// loads this file on demand, which keeps the first load small.

export interface QrShape {
  /** Width and height of the square view box, quiet zone included. */
  size: number;
  path: string;
}

const QUIET_ZONE = 4;

/** Error correction L: a receipt link is long, and a screen is a clean source. */
export function buildQr(text: string): QrShape {
  const qr = qrcode(0, "L");
  qr.addData(text);
  qr.make();
  const count = qr.getModuleCount();
  const parts: string[] = [];
  for (let y = 0; y < count; y += 1) {
    let x = 0;
    while (x < count) {
      if (!qr.isDark(y, x)) {
        x += 1;
        continue;
      }
      let end = x;
      while (end < count && qr.isDark(y, end)) end += 1;
      parts.push(
        `M${x + QUIET_ZONE} ${y + QUIET_ZONE}h${end - x}v1h-${end - x}z`,
      );
      x = end;
    }
  }
  return { size: count + 2 * QUIET_ZONE, path: parts.join("") };
}
