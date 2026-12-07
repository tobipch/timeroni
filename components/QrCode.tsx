import { encode } from "uqr";

/** A QR code as SVG: dark modules on white with a quiet zone, so phone cameras read it in either theme. */
export function QrCode({ sText, sLabel, nSize = 200 }: { sText: string; sLabel: string; nSize?: number }) {
  const { data, size } = encode(sText, { ecc: "M", border: 2 });
  const sPath = data.flatMap((aRow, nY) => aRow.flatMap((bDark, nX) => (bDark ? [`M${nX} ${nY}h1v1h-1z`] : []))).join("");
  return (
    <svg role="img" aria-label={sLabel} width={nSize} height={nSize} viewBox={`0 0 ${size} ${size}`} shapeRendering="crispEdges" className="rounded-lg">
      <rect width={size} height={size} fill="#fff" />
      <path d={sPath} fill="#000" />
    </svg>
  );
}
