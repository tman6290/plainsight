import { useMemo } from "react";
import { buildQr } from "../lib/qr.js";

/** A QR code as one SVG path. The default export lets the screen load it on demand. */
export default function QrCode({
  text,
  label,
}: {
  text: string;
  label: string;
}) {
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
