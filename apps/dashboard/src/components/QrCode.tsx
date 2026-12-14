import { useMemo } from "react";
import { buildQr } from "../invites.js";

interface QrCodeProps {
  text: string;
  label: string;
}

/** A QR code as one SVG path: no image, no data URL, no inline style. */
export function QrCode({ text, label }: QrCodeProps) {
  const qr = useMemo(() => buildQr(text), [text]);
  return (
    <svg
      className="qr"
      viewBox={`0 0 ${qr.size} ${qr.size}`}
      role="img"
      aria-label={label}
      shapeRendering="crispEdges"
    >
      <rect className="qr__ground" width={qr.size} height={qr.size} />
      <path className="qr__dark" d={qr.path} />
    </svg>
  );
}
