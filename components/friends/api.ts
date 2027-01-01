import type { Session } from "@/lib/db/schema";
import type { AskKind, FriendPrefs } from "@/lib/friends/protocol";
import type { FriendsNow } from "@/lib/friends/view";
import type { Base, Fair } from "@/lib/play/game";
import type { PastRace } from "@/lib/play/raceLog";
import type { FeedItem } from "@/lib/play/feed";
import type { EventId } from "@/lib/scramble/events";
import type { TimePrecision } from "@/lib/timer/time";
import type { FriendsHook } from "./useFriends";

/** The sheets over the menu. */
export type Page = { id: "person"; sId: string } | { id: "race"; sId: string | null } | { id: "all" } | { id: "add" } | { id: "ranking" } | { id: "activity" } | { id: "invite" } | { id: "chats" } | { id: "races" } | { id: "result"; race: PastRace } | { id: "chat"; sId: string } | { id: "link"; sCode: string };

export interface RaceOptions {
  event: EventId;
  fair: Fair;
  n: 0 | 1 | 3 | 5;
  base: Base | null;
  /** Where the own solves go: a session or S_TEMPORARY. */
  sSession: string;
  asked: string[];
}

/** What the menu and its sheets work with. */
export interface FriendsApi {
  now: FriendsNow;
  request: FriendsHook["request"];
  send: FriendsHook["send"];
  /** The name as it is shown ("You" for oneself). */
  name: (sId: string) => string;
  aFeed: FeedItem[];
  session: Session | null;
  /** The event of the timer, if it has a time. */
  event: EventId | null;
  nDp: TimePrecision;
  isBusy: () => boolean;
  open: (page: Page) => void;
  /** Back to the sheet before, or to the menu. */
  back: () => void;
  openMenu: () => void;
  setPrefs: (prefs: FriendPrefs) => void;
  race: (options: RaceOptions) => void;
  /** One more person is asked into the room of this kind; the first one opens it. */
  invite: (kind: Exclude<AskKind, "race">, sId: string, base: Base | null) => Promise<void>;
  /** Into a room of a tool. */
  goTo: (kind: Exclude<AskKind, "race">, sCode: string) => void;
  /** `sSession`: where the solves of a race go. */
  answer: (sId: string, bYes: boolean, sSession?: string) => void;
  /** Something did not work, or an answer that is not on the screen. */
  say: (sText: string) => void;
}
