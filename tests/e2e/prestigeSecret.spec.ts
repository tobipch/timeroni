import { expect, test, type Page } from "@playwright/test";
import type { MpRequest, MpRoomState } from "@/lib/prestige/protocol";
import type { MpRound } from "@/lib/prestige/rules";
import { storyState, type MpStory } from "@/lib/prestige/story";
import { consoleProblems, openTimer, sendRoomTime } from "./helpers";

// The secret journeys of Manchester Prestige with a fake room, so they run without a database.
test.use({ serviceWorkers: "block" });

/** A one-player room on the page itself (the server's own rules are covered by prestigeServer.test.ts). */
async function fakeRoom(page: Page, start: Pick<MpRoomState, "story" | "rounds">): Promise<MpRoomState> {
  const room: MpRoomState = { code: "KLMN", nVersion: 1, nRound: start.rounds.length + 1, members: [], aSubmitted: [], nMyMs: null, event: "333", ...start };
  await page.route("**/api/prestige", async (route) => {
    const request = route.request().postDataJSON() as MpRequest;
    if (request.action === "poll" && request.nVersion === room.nVersion) return route.fulfill({ json: { bUnchanged: true, nVersion: room.nVersion } });
    if (request.action === "create") room.members = [{ pid: request.pid, name: request.name, bActive: true, nSince: 1 }];
    if (request.action === "submit") {
      room.rounds = [...room.rounds, { n: room.nRound++, roster: request.pid, entries: [{ pid: request.pid, name: "Anna", ms: request.ms }], event: room.event }];
      const now = storyState(room.rounds, room.story, 1, room.event);
      if (room.story && now?.bWon && room.story.level === "hard") room.story = { ...room.story, bTicket: true };
    }
    if (request.action === "story") {
      const nStart = room.nRound;
      room.story = { bOn: request.bOn, nStart, nSeed: nStart * 100, level: request.level ?? "easy", aStarts: [nStart], ...(request.level === "secret" ? { secret: request.secret ?? "wallis" } : {}) };
    }
    if (request.action === "event") {
      room.event = request.event;
      room.notice = { pid: request.pid, name: "Anna", event: request.event, nRound: ++room.nRound };
    }
    if (request.action === "spirit" && room.story) room.story = { ...room.story, spirit: { nRound: room.nRound - 1, bUp: request.bUp } };
    room.nVersion++;
    return route.fulfill({ json: { bUnchanged: false, state: { ...room, rounds: room.rounds.filter((r) => r.n > ("nSinceRound" in request ? (request.nSinceRound ?? 0) : 0)) } } });
  });
  return room;
}

async function enterRoom(page: Page): Promise<void> {
  await openTimer(page);
  await page.goto("/tools");
  await page.getByRole("button", { name: /Manchester Prestige/ }).click();
  await page.getByRole("button", { name: "English" }).click();
  await page.getByLabel("Your name").fill("Anna");
  await page.getByRole("button", { name: "Create room" }).click();
  await expect(page.getByTestId("mp-room")).toBeVisible();
}

/** Sends a time and closes the round's result. */
async function play(page: Page, sTime: string): Promise<void> {
  await sendRoomTime(page, sTime);
  await page.getByTestId("mp-next").click();
}

test("the ticket: one try on a secret journey, the spirit helps once", async ({ page }) => {
  await fakeRoom(page, { story: { bOn: false, nStart: 0, nSeed: 0, level: "hard", bTicket: true }, rounds: [] });
  await enterRoom(page);
  await page.getByTestId("mp-story-start").click();
  // Nobody knows which story the ticket holds.
  await expect(page.getByTestId("mp-ticket")).toContainText("1 try");
  await expect(page.getByTestId("mp-new-story")).not.toContainText("Dancing");
  await page.getByTestId("mp-ticket").click();
  await expect(page.getByTestId("mp-secret-screen")).toContainText("Dancing is forbidden");
  await page.getByRole("button", { name: "Let's go" }).click();
  await expect(page.getByTestId("mp-stage-title")).toHaveText("Sun over Sierre");
  await expect(page.getByTestId("mp-stars")).toHaveAttribute("aria-label", "0 / 13 stars");

  // A missed star: the stamp in the result and over the story.
  await sendRoomTime(page, "13.20");
  await expect(page.getByTestId("mp-stage-result")).toContainText("Dancing is forbidden!");
  await expect(page.getByTestId("mp-stage-result")).toContainText("No star");
  await page.getByTestId("mp-next").click();
  await expect(page.getByTestId("mp-stamp")).toHaveText("Dancing is forbidden!");

  // Out of water: the spirit, the same stage again.
  await sendRoomTime(page, "14.20");
  await expect(page.getByTestId("mp-spirit")).toContainText("Spirit on our side!");
  await page.getByRole("button", { name: "Get up and go on" }).click();
  await expect(page.getByTestId("mp-spirit")).toHaveCount(0);
  await page.getByTestId("mp-next").click();
  await expect(page.getByTestId("mp-stage-title")).toHaveText("The Rhone is rising");
  await play(page, "9.20");
  await expect(page.getByTestId("mp-stage-title")).toHaveText("In the vineyard at Visperterminen");
  await expect(page.getByTestId("mp-stars")).toHaveAttribute("aria-label", "1 / 13 stars");

  // Lost: the one try is over, and the new story sheet has no ticket.
  await play(page, "9.20");
  await play(page, "12.20");
  await sendRoomTime(page, "DNF");
  await expect(page.getByTestId("mp-spirit")).toHaveCount(0);
  await expect(page.getByTestId("mp-secret-screen")).toContainText("That was your one try.", { timeout: 15_000 });
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByTestId("mp-next").click();
  await page.getByTestId("mp-story").click();
  await expect(page.getByTestId("mp-new-story")).toBeVisible();
  await expect(page.getByTestId("mp-ticket")).toHaveCount(0);
  // The blocked service worker (see above) reports itself.
  expect(consoleProblems(page).filter((s) => !/service worker/i.test(s))).toEqual([]);
});

test("admins see both secret stories and pick one", async ({ page }) => {
  await page.route("**/api/account", (route) => route.fulfill({ json: { bConfigured: true, user: { id: "1", name: "Admin", image: null, wcaId: "2016ABCD01", bAdmin: true } } }));
  await page.route("**/api/sync", (route) => route.fulfill({ json: { v: 2, rejected: [], records: [], nRev: 0, bMore: false, nInvalid: 0 } }));
  await fakeRoom(page, { story: null, rounds: [] });
  await enterRoom(page);
  await page.getByTestId("mp-story-start").click();
  await expect(page.getByTestId("mp-admin-stories").getByRole("button")).toHaveCount(2);
  await page.getByRole("button", { name: /Wallisellen to Schoppernau/ }).click();
  await expect(page.getByTestId("mp-secret-screen")).toContainText("Wallisellen to Schoppernau");
  await page.getByRole("button", { name: "Let's go" }).click();
  await expect(page.getByTestId("mp-stage-title")).toHaveText("We should have gone to the Valais");
});

test("winning a hard journey shows the ticket in the finale", async ({ page }) => {
  // Getting faster every round wins this seed; the last round is still to come.
  const ms = (n: number) => 10_000 - n * 150;
  const rounds = (n: number): MpRound[] => Array.from({ length: n }, (_, i) => ({ n: i + 1, roster: "old", entries: [{ pid: "old", name: "Anna", ms: ms(i + 1) }] }));
  const story = (nSeed: number): MpStory => ({ bOn: true, nStart: 1, nSeed, level: "hard" });
  const wins = (nSeed: number) => Array.from({ length: 13 }, (_, i) => i + 1).find((n) => storyState(rounds(n), story(nSeed), 1)?.bWon) ?? 0;
  const nSeed = Array.from({ length: 500 }, (_, i) => i).find((n) => wins(n) > 0) ?? 0;
  const nLast = wins(nSeed);
  await fakeRoom(page, { story: story(nSeed), rounds: rounds(nLast - 1) });
  await enterRoom(page);
  await sendRoomTime(page, (ms(nLast) / 1000).toFixed(2));
  await expect(page.getByTestId("mp-finale")).toContainText("The sea!", { timeout: 15_000 });
  await page.getByTestId("mp-ticket").click();
  await expect(page.getByTestId("mp-finale")).toHaveCount(0);
  await expect(page.getByTestId("mp-secret-screen")).toContainText("Your story");
});

test("another event in the middle of a story: a warm-up round, then the same stage with fitting numbers", async ({ page }) => {
  const story: MpStory = { bOn: true, nStart: 1, nSeed: 7, level: "medium" };
  await fakeRoom(page, { story, rounds: [{ n: 1, roster: "old", entries: [{ pid: "old", name: "Anna", ms: 10_200 }] }] });
  await enterRoom(page);
  const stage = (await page.getByTestId("mp-stage-title").textContent()) ?? "";
  const pick = page.getByTestId("mp-event-pick");
  await expect(pick).toHaveText("3x3");
  await pick.click();
  await expect(page.getByRole("button", { name: "Pick an event" })).toBeDisabled();
  await page.getByTestId("mp-events").getByRole("button", { name: "Megaminx" }).click();
  await expect(page.getByRole("dialog")).toContainText("begins with a warm-up round");
  await page.getByRole("button", { name: "Switch everyone to Megaminx" }).click();
  await expect(pick).toHaveText("Megaminx");
  // The own switch needs no notice. The scramble is a Megaminx one.
  await expect(page.getByTestId("mp-notice")).toHaveCount(0);
  await expect(page.getByTestId("mp-scramble")).toContainText("++", { timeout: 20_000 });
  await expect(page.getByTestId("mp-stage-title")).toHaveText(stage);
  await expect(page.getByTestId("mp-challenge")).toHaveText("Warm-up in Megaminx: this round costs nothing, the stage comes next.");
  await sendRoomTime(page, "1:12.20");
  await expect(page.getByTestId("mp-sum")).toHaveText("72");
  await expect(page.getByTestId("mp-warmup-result")).toContainText("Warmed up in Megaminx");
  await expect(page.getByTestId("mp-stage-result")).toHaveCount(0);
  await page.getByTestId("mp-next").click();
  await expect(page.getByTestId("mp-stage-title")).toHaveText(stage);
  await expect(page.getByTestId("mp-challenge")).not.toContainText("Warm-up");
  await expect(page.getByTestId("mp-root")).toHaveText("72");
  await page.getByRole("button", { name: "History" }).click();
  await expect(page.getByTestId("mp-history")).toContainText("Megaminx: Root and PB start over");
  await page.getByRole("dialog").getByRole("button", { name: "Close" }).click();
  await sendRoomTime(page, "1:08.20");
  await expect(page.getByTestId("mp-stage-result")).toContainText(stage);
});
