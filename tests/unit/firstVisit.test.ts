import { afterEach, expect, test, vi } from "vitest";
import { firstVisitScript } from "@/lib/pwa/firstVisit";

const LIST = { aPage: ["/vendor/cubing/page.js"], aWorker: ["/vendor/cubing/worker.js"] };

/** Runs the inline script with a stand-in for the browser; returns the preloaded and the fetched files. */
function run(sPath: string, bController: boolean) {
  const aPreloaded: string[] = [];
  const fetchMock = vi.fn(() => Promise.reject(new Error("offline")));
  vi.stubGlobal("location", { pathname: sPath });
  vi.stubGlobal("navigator", { serviceWorker: { controller: bController ? {} : null } });
  vi.stubGlobal("document", {
    createElement: () => ({ setAttribute: () => undefined }),
    head: { append: (el: { rel: string; href: string }) => aPreloaded.push(`${el.rel} ${el.href}`) },
  });
  vi.stubGlobal("fetch", fetchMock);
  new Function(firstVisitScript(LIST))();
  return { aPreloaded, aFetched: (fetchMock.mock.calls as unknown[][]).map((a) => a[0]) };
}

afterEach(() => vi.unstubAllGlobals());

test("the first visit preloads the page's modules and only fetches the worker's", () => {
  expect(run("/", false)).toEqual({ aPreloaded: ["modulepreload /vendor/cubing/page.js"], aFetched: ["/vendor/cubing/worker.js"] });
});

test("nothing is asked for on other pages or with a service worker", () => {
  expect(run("/stats", false)).toEqual({ aPreloaded: [], aFetched: [] });
  expect(run("/", true)).toEqual({ aPreloaded: [], aFetched: [] });
});
