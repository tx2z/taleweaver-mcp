import { encode } from "uqr";

const QUIET_ZONE = 2;

/** The QR code of `text`, drawn locally as an SVG; the text never leaves the browser. */
export function QrCode({ text }: { text: string }) {
  const { data } = encode(text);
  const modules = data.flatMap((row, y) =>
    row.flatMap((dark, x) =>
      dark ? [`M${String(x)} ${String(y)}h1v1h-1z`] : [],
    ),
  );
  const side = data.length + 2 * QUIET_ZONE;
  return (
    <svg
      viewBox={`${String(-QUIET_ZONE)} ${String(-QUIET_ZONE)} ${String(side)} ${String(side)}`}
      role="img"
      aria-label="QR code of the invite link"
      shapeRendering="crispEdges"
      className="size-48 bg-white"
    >
      <path d={modules.join("")} fill="black" />
    </svg>
  );
}
