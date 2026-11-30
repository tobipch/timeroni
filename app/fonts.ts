import localFont from "next/font/local";

/*
 * Recursive (SIL OFL 1.1, github.com/arrowtype/recursive), Latin subset with the weight and monospace
 * axes (~70 KB). Self-hosted by Next.js, so it is precached and works offline.
 */
export const recursive = localFont({
  src: "../node_modules/@fontsource-variable/recursive/files/recursive-latin-mono-normal.woff2",
  weight: "300 1000",
  display: "swap",
  variable: "--font-recursive",
  fallback: ["ui-monospace", "Menlo", "monospace"],
});
