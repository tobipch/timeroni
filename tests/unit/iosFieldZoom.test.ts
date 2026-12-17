import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/*
 * iOS Safari zooms the page in when a text field or select below 16 px gets focus, and the zoom stays.
 * globals.css gives fields 16 px unless a class sets a smaller size explicitly; this guards those classes.
 */
function tsxFiles(sDir: string): string[] {
  return readdirSync(sDir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory() ? tsxFiles(join(sDir, entry.name)) : entry.name.endsWith(".tsx") ? [join(sDir, entry.name)] : [],
  );
}

const RE_SMALL = /\btext-(xs|sm|\[(\d|1[0-5])px\])/;

describe("form fields on iOS", () => {
  it("no text field or select sets a font size below 16 px", () => {
    const aFound: string[] = [];
    for (const sFile of [...tsxFiles("components"), ...tsxFiles("app")]) {
      const sSource = readFileSync(sFile, "utf8");
      for (const match of sSource.matchAll(/<(input|select|textarea)\b([\s\S]*?)\/?>/g)) {
        const sBody = match[2] ?? "";
        if (/type="(checkbox|range|radio|file|color)"/.test(sBody)) continue;
        if (RE_SMALL.test(/className=\{?[`"]([^`"]*)/.exec(sBody)?.[1] ?? "")) aFound.push(`${sFile}: <${match[1]}>`);
      }
      // Fields that take their classes from a prop.
      for (const match of sSource.matchAll(/<TargetInput\b[\s\S]*?sClassName="([^"]*)"/g)) {
        if (RE_SMALL.test(match[1] ?? "")) aFound.push(`${sFile}: <TargetInput>`);
      }
    }
    expect(aFound).toEqual([]);
  });
});
