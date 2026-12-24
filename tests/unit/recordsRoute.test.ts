import { afterEach, describe, expect, it, vi } from "vitest";
import { GET } from "@/app/api/records/route";
import { regionRecordsSchema } from "@/lib/records/records";

// The WCA's answers in their real shape (checked against the live API 2026-12-24), sample values.
const M_WCA: Record<string, unknown> = {
  "/records": {
    world_records: { "333": { single: 251, average: 351 } },
    continental_records: { _Europe: { "333": { single: 276, average: 437 } }, _Oceania: { "333": { single: 381, average: 538 } } },
    national_records: { Switzerland: { "333": { single: 463, average: 564 } }, Australia: { "333": { single: 381, average: 538 } } },
  },
  "/persons/2020TEST01": {
    person: { name: "Test", country_iso2: "AU", country: { id: "Australia", name: "Australia", continent_id: "_Oceania", iso2: "AU" } },
    personal_records: { "333": { single: { id: 1, event_id: "333", best: 912, world_rank: 5 }, average: { id: 2, event_id: "333", best: 1053, world_rank: 5 } }, magic: { single: { best: 130 } } },
  },
};

const ask = (sQuery: string) => GET(new Request(`http://localhost/api/records?${sQuery}`));

describe("GET /api/records", () => {
  const stubWca = () =>
    vi.stubGlobal("fetch", (sUrl: string) => {
      const answer = M_WCA[sUrl.replace(/^.*\/api\/v0/, "")];
      return Promise.resolve(answer ? Response.json(answer) : new Response("", { status: 404 }));
    });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("only a WCA profile: its country and its PRs", async () => {
    stubWca();
    const response = await ask("wca=2020TEST01");
    expect(response.status).toBe(200);
    const records = regionRecordsSchema.parse(await response.json());
    expect(records).toMatchObject({ sCountryIso2: "AU", personal: { "333": { single: 912, average: 1053 }, magic: { single: 130 } } });
    expect(records.events["333"]?.nr).toEqual({ single: 381, average: 538 });
  });

  it("a picked country wins, the PRs stay; without a profile there are none", async () => {
    stubWca();
    expect(await (await ask("country=CH&wca=2020TEST01")).json()).toMatchObject({ sCountryIso2: "CH", personal: { "333": { single: 912 } } });
    const plain = (await (await ask("country=CH")).json()) as object;
    expect(plain).toMatchObject({ sCountryIso2: "CH" });
    expect(plain).not.toHaveProperty("personal");
  });

  it("answers 400 without a country or profile and 502 when the WCA fails", async () => {
    stubWca();
    expect((await ask("")).status).toBe(400);
    expect((await ask("country=XX")).status).toBe(400);
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    expect((await ask("wca=2020NONE01")).status).toBe(502);
  });
});
