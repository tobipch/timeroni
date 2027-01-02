"use client";
import dynamic from "next/dynamic";
import { useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { ChevronLeftIcon } from "@/components/Icons";
import { SettingsOverview } from "./SettingsOverview";
import type { TutorialId } from "@/lib/tutorials/content";
import { A_GROUPS, closeGroup, forgetOpenedFromCards, getGroup, subscribeHash } from "./settingsGroup";
import { AppearanceSetting } from "./AppearanceSetting";
import { FontPreview } from "./FontPreview";
import { BackgroundSetting } from "./BackgroundSetting";
import { GradientSetting } from "./GradientSetting";
import { ThemeSetting } from "./ThemeSetting";
import { DisplayInfo } from "./DisplayInfo";
import { A_WCA_COUNTRIES } from "@/lib/records/countries";
import { useRecordsInfo } from "@/lib/records/client";
import { getDataStore, useData } from "@/lib/data/client";
import type { ErrorLogEntry } from "@/lib/db/schema";
import { errorCode } from "@/lib/signals/protocol";
import {
  A_APPEARANCE_KEYS,
  A_GENERAL_KEYS,
  defaultsFor,
  getServerSettings,
  getSettings,
  subscribeSettings,
  updateSettings,
  type Settings,
} from "@/lib/settings/settings";
import { canVibrate } from "@/lib/platform/haptics";
import { PageMain } from "@/components/shell/PageMain";
import { BluetoothSettings } from "./BluetoothSettings";
import { StarsTitle } from "@/components/stars/StarsTitle";
import { StackmatSettings } from "./StackmatSettings";

// The account overview, the tutorials (scenes, practice fields) and the updates list load only when they are opened.
const AccountPage = dynamic(() => import("@/components/account/AccountPage").then((m) => m.AccountPage));
const TutorialsPage = dynamic(() => import("@/components/tutorials/TutorialsPage").then((m) => m.TutorialsPage));
const UpdatesPage = dynamic(() => import("@/components/updates/UpdatesPage").then((m) => m.UpdatesPage));
const GesturesPage = dynamic(() => import("@/components/tutorials/TutorialsPage").then((m) => m.GesturesPage));
const StoryViewer = dynamic(() => import("@/components/tutorials/StoryViewer").then((m) => m.StoryViewer));
const SetupViewer = dynamic(() => import("@/components/tutorials/SetupViewer").then((m) => m.SetupViewer));

function Section({ sTitle, children }: { sTitle: string; children: ReactNode }) {
  return (
    <section className="rounded-2xl bg-surface p-4">
      <h2 className="mb-2 text-sm font-semibold tracking-wide text-muted uppercase">{sTitle}</h2>
      <div className="flex flex-col divide-y divide-surface-2">{children}</div>
    </section>
  );
}

function Row({ sLabel, children }: { sLabel: string; children: ReactNode }) {
  return (
    <label className="flex min-h-12 items-center justify-between gap-4 py-1">
      <span>{sLabel}</span>
      {children}
    </label>
  );
}

/** Where the record crowns' records come from, and when they were fetched. */
function RecordsInfo({ bManual }: { bManual: boolean }) {
  const info = useRecordsInfo();
  const [nNow] = useState(() => Date.now());
  let sText = bManual ? "Records load when you are online." : "Sign in with WCA or pick a country to get records.";
  if (info) {
    const nDays = Math.floor((nNow - info.nFetchedAt) / 86_400_000);
    sText = `Records of ${info.sCountry}, updated ${nDays <= 0 ? "today" : nDays === 1 ? "yesterday" : `${nDays} days ago`}.`;
  }
  return (
    <p className="py-2 text-sm text-muted" data-testid="records-info">
      A purple crown for times under your WCA PR (only when signed in with WCA), green, orange and red crowns for a national, continental or world record. {sText}
    </p>
  );
}

/** Switch as in CubeTime; the real checkbox covers it invisibly (keyboard, screen readers, tests). */
function Toggle({ bChecked, onChange }: { bChecked: boolean; onChange: (b: boolean) => void }) {
  return (
    <span className="relative inline-flex h-[31px] w-[51px] shrink-0">
      <input
        type="checkbox"
        className="peer absolute inset-0 z-10 m-0 cursor-pointer opacity-0"
        checked={bChecked}
        onChange={(e) => onChange(e.target.checked)}
      />
      <span
        aria-hidden="true"
        className="h-full w-full rounded-full bg-muted/40 transition-colors peer-checked:bg-accent peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-accent"
      />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute top-[2px] left-[2px] h-[27px] w-[27px] rounded-full bg-white shadow transition-transform peer-checked:translate-x-5"
      />
    </span>
  );
}

const subscribeNever = () => () => undefined;

/** Only shown where the device can vibrate (user decision: hidden on iPhone and iPad). */
function HapticsSetting({ bChecked, onChange }: { bChecked: boolean; onChange: (b: boolean) => void }) {
  const bAvailable = useSyncExternalStore(subscribeNever, canVibrate, () => false);
  if (!bAvailable) return null;
  return (
    <Row sLabel="Haptic Feedback">
      <Toggle bChecked={bChecked} onChange={onChange} />
    </Row>
  );
}

function Slider({ nMin, nMax, nStep, nValue, onChange }: { nMin: number; nMax: number; nStep: number; nValue: number; onChange: (n: number) => void }) {
  return (
    <input
      type="range"
      min={nMin}
      max={nMax}
      step={nStep}
      className="w-40 accent-accent"
      value={nValue}
      onChange={(e) => onChange(Number(e.target.value))}
    />
  );
}

const S_SELECT = "rounded-md bg-surface-2 px-2 py-1";
const S_RESET = "my-2 self-start rounded-lg bg-surface-2 px-3 py-2 text-sm font-semibold text-accent-text";

/** Open source parts shipped with the app (license fields of their packages). */
const A_LICENSES: readonly [string, string][] = [
  ["Recursive font", "SIL OFL 1.1"],
  ["cubing.js", "MPL-2.0 or GPL-3.0-or-later"],
  ["BLDDB (Zixing Wang), 3BLD algorithms", "GPL-3.0"],
  ["FTO solver (Chen Shuang, cs0x7f)", "MIT"],
  ["Puzzle icons (cubing/icons)", "MIT"],
  ["Next.js, React, Zod, uqr", "MIT"],
  ["gan-web-bluetooth, btcube-web, aes-js, crypto-js, bitstream (smart cubes)", "MIT"],
  ["RxJS (smart cubes)", "Apache-2.0"],
  ["Dexie, Drizzle ORM", "Apache-2.0"],
  ["Auth.js", "ISC"],
  ["mysql2, aws-ssl-profiles, iconv-lite, lru.min, sql-escaper, generate-function (database driver)", "MIT"],
  ["long (database driver)", "Apache-2.0"],
  ["random-uint-below", "Unlicense"],
];

function formatDate(nMs: number): string {
  return new Date(nMs).toISOString().replace("T", " ").slice(0, 19);
}

export function SettingsScreen() {
  const group = useSyncExternalStore(subscribeHash, getGroup, () => null);
  useEffect(() => forgetOpenedFromCards, []);
  const settings = useSyncExternalStore(subscribeSettings, getSettings, getServerSettings);
  const data = useData();
  const [bSaveFailed, setSaveFailed] = useState(false);
  const [aLog, setLog] = useState<ErrorLogEntry[]>([]);
  const [nLogVersion, setLogVersion] = useState(0);
  const [sCopyState, setCopyState] = useState<string | null>(null);

  useEffect(() => {
    let bCancelled = false;
    void getDataStore().getErrorLog().then((aEntries) => {
      if (!bCancelled) setLog(aEntries);
    });
    return () => {
      bCancelled = true;
    };
  }, [nLogVersion, data]);

  const save = (patch: Partial<Settings>) => setSaveFailed(!updateSettings(patch));

  const copyLog = async () => {
    const sText = aLog.map((e) => `${formatDate(e.createdAt)} [${e.source}] #${String(errorCode(e.message)).padStart(4, "0")} ${e.message}`).join("\n");
    try {
      await navigator.clipboard.writeText(sText || "(empty)");
      setCopyState("Copied.");
    } catch (error: unknown) {
      setCopyState(`Copy failed: ${error instanceof Error ? error.message : String(error)}`);
    }
  };

  return (
    <PageMain>
      <div className={`mx-auto flex ${group === "sync" ? "max-w-5xl" : "max-w-xl"} flex-col gap-4 p-4 pt-[calc(env(safe-area-inset-top)+16px)]`}>
        {group === null ? (
          <>
            <h1 className="text-[34px] leading-tight font-bold">Settings</h1>
            <SettingsOverview />
          </>
        ) : (
          <>
            <button type="button" className="-ml-1 flex items-center gap-0.5 self-start text-accent-text" onClick={closeGroup}>
              <ChevronLeftIcon />
              {group === "gestures" ? "Tutorials" : "Settings"}
            </button>
            {group === "about" ? (
              <StarsTitle sTitle="About" sClassName="text-[34px] leading-tight font-bold" />
            ) : (
              <h1 className={group === "sync" ? "sr-only" : "text-[34px] leading-tight font-bold"}>{A_GROUPS.find((g) => g.id === group)?.sTitle}</h1>
            )}
            {bSaveFailed && (
              <p role="alert" className="text-sm text-warn-12">
                Settings could not be saved on this device. They apply until you reload.
              </p>
            )}
          </>
        )}

        {group === "sync" && (
          <ErrorBoundary name="Account" bCompact>
            <AccountPage />
          </ErrorBoundary>
        )}

        {group === "updates" && (
          <ErrorBoundary name="Updates" bCompact>
            <UpdatesPage />
          </ErrorBoundary>
        )}

        {group === "general" && (
          <>

            <Section sTitle="General">
              <Row sLabel="Use Inspection">
                <Toggle bChecked={settings.bInspection} onChange={(b) => save({ bInspection: b })} />
              </Row>
              {settings.bInspection && (
                <>
                  <Row sLabel="Inspection Counts Down">
                    <Toggle bChecked={settings.bInspectionCountdown} onChange={(b) => save({ bInspectionCountdown: b })} />
                  </Row>
                  <Row sLabel="Show Cancel Inspection">
                    <Toggle bChecked={settings.bShowCancelInspection} onChange={(b) => save({ bShowCancelInspection: b })} />
                  </Row>
                  <Row sLabel="Inspection Alert">
                    <Toggle bChecked={settings.inspectionAlert !== "off"} onChange={(b) => save({ inspectionAlert: b ? "voice" : "off" })} />
                  </Row>
                  {settings.inspectionAlert !== "off" && (
                    <Row sLabel="Inspection Alert Type">
                      <select
                        aria-label="Inspection Alert Type"
                        className={S_SELECT}
                        value={settings.inspectionAlert}
                        onChange={(e) => save({ inspectionAlert: e.target.value === "beep" ? "beep" : "voice" })}
                      >
                        <option value="voice">Voice</option>
                        <option value="beep">Boop</option>
                      </select>
                    </Row>
                  )}
                </>
              )}
              <Row sLabel={`Hold Down Time: ${(settings.nHoldMs / 1000).toFixed(2)} s`}>
                <Slider nMin={0} nMax={1000} nStep={50} nValue={settings.nHoldMs} onChange={(n) => save({ nHoldMs: n })} />
              </Row>
              <Row sLabel="Timer Mode">
                <select aria-label="Timer Mode" className={S_SELECT} value={settings.timerMode} onChange={(e) => save({ timerMode: e.target.value === "typing" ? "typing" : "timer" })}>
                  <option value="timer">Timer</option>
                  <option value="typing">Typing</option>
                </select>
              </Row>
              {settings.timerMode === "timer" && (
                <Row sLabel="Timer Update">
                  <select
                    aria-label="Timer Update"
                    className={S_SELECT}
                    value={settings.nTimerUpdate}
                    onChange={(e) => {
                      const n = Number(e.target.value);
                      save({ nTimerUpdate: n === -1 || n === 0 || n === 1 || n === 2 ? n : 3 });
                    }}
                  >
                    <option value={-1}>None</option>
                    <option value={0}>0 d.p.</option>
                    <option value={1}>1 d.p.</option>
                    <option value={2}>2 d.p.</option>
                    <option value={3}>3 d.p.</option>
                  </select>
                </Row>
              )}
              <Row sLabel="Show draw scramble on timer">
                <Toggle bChecked={settings.bShowScrambleImage} onChange={(b) => save({ bShowScrambleImage: b })} />
              </Row>
              <Row sLabel="Show BLD memo letters">
                <Toggle bChecked={settings.bShowBldMemoLetters} onChange={(b) => save({ bShowBldMemoLetters: b })} />
              </Row>
              <Row sLabel="Show stats on timer">
                <Toggle bChecked={settings.bShowStatsOnTimer} onChange={(b) => save({ bShowStatsOnTimer: b })} />
              </Row>
              <Row sLabel="Show zen mode button">
                <Toggle bChecked={settings.bShowZenMode} onChange={(b) => save({ bShowZenMode: b })} />
              </Row>
              <Row sLabel="Show typing button">
                <Toggle bChecked={settings.bShowTypingButton} onChange={(b) => save({ bShowTypingButton: b })} />
              </Row>
              <Row sLabel="Show Solve Deletion Prompt">
                <Toggle bChecked={settings.bPromptDelete} onChange={(b) => save({ bPromptDelete: b })} />
              </Row>
              <HapticsSetting bChecked={settings.bHaptics} onChange={(b) => save({ bHaptics: b })} />
              <Row sLabel={`Gesture Activation Distance: ${settings.nGestureDistance}`}>
                <Slider nMin={20} nMax={300} nStep={10} nValue={settings.nGestureDistance} onChange={(n) => save({ nGestureDistance: n })} />
              </Row>
              <Row sLabel="Times Displayed To">
                <select aria-label="Times Displayed To" className={S_SELECT} value={settings.nTimesDp} onChange={(e) => save({ nTimesDp: e.target.value === "2" ? 2 : 3 })}>
                  <option value="2">2 d.p.</option>
                  <option value="3">3 d.p.</option>
                </select>
              </Row>
              <Row sLabel="Day Starts At">
                <select
                  aria-label="Day Starts At"
                  className={S_SELECT}
                  value={settings.nDayStartHour}
                  onChange={(e) => save({ nDayStartHour: Math.min(6, Math.max(0, Number(e.target.value))) })}
                >
                  {[0, 1, 2, 3, 4, 5, 6].map((n) => (
                    <option key={n} value={n}>
                      {n === 0 ? "Midnight" : `${n}:00`}
                    </option>
                  ))}
                </select>
              </Row>
              <Row sLabel="Show medals on timer">
                <Toggle bChecked={settings.bMedalsOnTimer} onChange={(b) => save({ bMedalsOnTimer: b })} />
              </Row>
              <Row sLabel="Record Crowns">
                <Toggle bChecked={settings.bRecordCrowns} onChange={(b) => save({ bRecordCrowns: b })} />
              </Row>
              {settings.bRecordCrowns && (
                <>
                  <Row sLabel="Record Country">
                    <select aria-label="Record Country" className={`${S_SELECT} max-w-[55%]`} value={settings.sRecordCountry} onChange={(e) => save({ sRecordCountry: e.target.value })}>
                      <option value="">From WCA profile</option>
                      {A_WCA_COUNTRIES.map((c) => (
                        <option key={c.sIso2} value={c.sIso2}>
                          {c.sName}
                        </option>
                      ))}
                    </select>
                  </Row>
                  <RecordsInfo bManual={settings.sRecordCountry !== ""} />
                </>
              )}
              <button type="button" className={S_RESET} onClick={() => save(defaultsFor(A_GENERAL_KEYS))}>
                Reset General Settings
              </button>
            </Section>
          </>
        )}

        {group === "appearance" && (
          <>
            <Section sTitle="Appearance">
              <AppearanceSetting settings={settings} onChange={save} />
              <ThemeSetting value={settings.themePreset} onChange={(id) => save({ themePreset: id })} />
              <GradientSetting bStatic={settings.bStaticGradient} onChange={(b) => save({ bStaticGradient: b })} />
              <Row sLabel="Graph Glow">
                <Toggle bChecked={settings.bGraphGlow} onChange={(b) => save({ bGraphGlow: b })} />
              </Row>
              <Row sLabel="Graph Animation">
                <Toggle bChecked={settings.bGraphAnimation} onChange={(b) => save({ bGraphAnimation: b })} />
              </Row>
              <Row sLabel="Show Confetti">
                <Toggle bChecked={settings.bShowConfetti} onChange={(b) => save({ bShowConfetti: b })} />
              </Row>
              <Row sLabel="Scramble Image Size">
                <select
                  aria-label="Scramble Image Size"
                  className={S_SELECT}
                  value={settings.scrambleImageSize}
                  onChange={(e) => save({ scrambleImageSize: e.target.value === "small" ? "small" : e.target.value === "large" ? "large" : "medium" })}
                >
                  <option value="small">Small</option>
                  <option value="medium">Medium</option>
                  <option value="large">Large</option>
                </select>
              </Row>
              {/* CubeTime's "Font Settings" group. */}
              <h3 className="pt-4 pb-1 text-xs font-semibold tracking-wide text-muted uppercase">Font Settings</h3>
              <Row sLabel={`Scramble Size: ${settings.nScrambleFontSize}`}>
                <Slider nMin={15} nMax={36} nStep={1} nValue={settings.nScrambleFontSize} onChange={(n) => save({ nScrambleFontSize: n })} />
              </Row>
              <FontPreview nScrambleSize={settings.nScrambleFontSize} onScrambleSize={(n) => save({ nScrambleFontSize: n })} />
              <Row sLabel={`Font Weight: ${settings.nFontWeight}`}>
                <Slider nMin={300} nMax={800} nStep={1} nValue={settings.nFontWeight} onChange={(n) => save({ nFontWeight: n })} />
              </Row>
              <Row sLabel={`Font Casualness: ${settings.nFontCasual.toFixed(2)}`}>
                <Slider nMin={0} nMax={1} nStep={0.01} nValue={settings.nFontCasual} onChange={(n) => save({ nFontCasual: n })} />
              </Row>
              <Row sLabel="Cursive Font">
                <Toggle bChecked={settings.bFontCursive} onChange={(b) => save({ bFontCursive: b })} />
              </Row>
              <button type="button" className={S_RESET} onClick={() => save(defaultsFor(A_APPEARANCE_KEYS))}>
                Reset Appearance Settings
              </button>
            </Section>

            <Section sTitle="Background Image">
              <BackgroundSetting settings={settings} save={save} />
            </Section>
          </>
        )}

        {group === "bluetooth" && <BluetoothSettings bTypingMode={settings.timerMode === "typing"} />}
        {group === "stackmat" && <StackmatSettings bTypingMode={settings.timerMode === "typing"} />}

        {(group === "tutorials" || group?.startsWith("tutorial-")) && <TutorialsPage />}
        {group === "tutorial-setup" && <SetupViewer onClose={closeGroup} />}
        {group === "gestures" && <GesturesPage />}
        {group?.startsWith("tutorial-") && group !== "tutorial-setup" && (
          <StoryViewer key={group} id={group.slice("tutorial-".length) as TutorialId} onClose={closeGroup} />
        )}

        {group === "about" && (
          <>
            <Section sTitle="Help & About Us">
              <div className="flex flex-col gap-2 py-3 text-sm">
                <p>
                  <span className="font-semibold">Timeroni</span>, a speedcubing timer. Its look and behaviour follow CubeTime; the code is
                  Timeroni&apos;s own.
                </p>
                <p>
                  Timeroni is free software under the GNU General Public License v3.0.
                </p>
                <h3 className="mt-2 font-semibold">Privacy</h3>
                <ul className="flex list-disc flex-col gap-1 pl-5 text-muted" data-testid="privacy">
                  <li>Without sign-in, your sessions, times and settings stay on this device.</li>
                  <li>
                    With &quot;Sign in with WCA&quot;, they are synced to Timeroni&apos;s server (stored in Switzerland) together with your WCA
                    name, WCA ID and avatar, so your other devices get them. Sign Out keeps them on this device.
                  </li>
                  <li>
                    Record crowns ask Timeroni&apos;s server for the records of your country and your official PRs (your WCA ID and the chosen country are
                    sent; the server asks the WCA). When your official PRs change, it also asks for the competition. Your practice is compared on this device.
                  </li>
                  <li>
                    Weekly Competition is only for people signed in with WCA. Everyone who takes part sees your WCA name, WCA ID and your times
                    of the competition; the server compares them with your official and your synced times to find unrealistic ones.
                  </li>
                  <li>A Stackmat timer is read from the audio input on this device. Nothing is recorded or sent.</li>
                  <li>Cube Battle and Manchester Prestige send your player name and results to the room on the server.</li>
                  <li>
                    Battle royale and races between friends do the same, with your best times and your usual time for a fair race.
                    Everyone in the room sees them.
                  </li>
                  <li>
                    Friends is only for people signed in with WCA. Nothing is shared before you choose. Then only people you accepted see
                    what you allow: when you are online, your event, newest times and scramble, PBs, bests per event and the number of solves per day.
                    PBs are deleted after 30 days. A chat is shown only to the two friends; its messages are stored on the server (not end-to-end
                    encrypted) and deleted after 30 days, or when one removes the other. You can hide everything, from one friend or from all, at any time.
                  </li>
                  <li>
                    To stop abuse, the server counts requests to rooms, record crowns, speed numbers and problem counts per IP address. Only a hash of the address is
                    kept, for at most two hours.
                  </li>
                  <li>
                    Send Feedback sends your text, the type of device and whether Timeroni is installed. If you are signed in, your WCA name and
                    ID are sent along, so we can get back to you; otherwise it is anonymous. For the daily limit, a hash of the
                    IP address and a random device number are kept apart from the text, for about a day.
                  </li>
                  <li>
                    Each visit sends anonymous speed numbers once (load times, delay after a tap, start page, phone or computer, and a
                    rough session size like &quot;1k-9k solves&quot;), so slow spots can be found. No account, no device ID, no times; deleted
                    after 90 days. The rate limit above applies too.
                  </li>
                  <li data-testid="privacy-signals">
                    Each visit also sends anonymous error numbers, the app version, the browser type and a few counts (such as deleted solves
                    or failed saves), so problems can be found. No account, no device ID, no times, no names, no error texts (only the kind of error
                    and its place in the code); deleted after 90 days.
                  </li>
                  <li>No ads, no tracking across visits.</li>
                </ul>
                <h3 className="mt-2 font-semibold">Open source licenses</h3>
                <ul className="text-muted" data-testid="licenses">
                  {A_LICENSES.map(([sName, sLicense]) => (
                    <li key={sName}>
                      {sName}: {sLicense}
                    </li>
                  ))}
                </ul>
              </div>
            </Section>

            <Section sTitle="Storage">
              <div className="flex min-h-12 items-center justify-between py-1" data-testid="persist-status">
                <span>Persistent storage</span>
                <span className="text-muted">{data.bPersisted === null ? "unknown" : data.bPersisted ? "yes" : "no"}</span>
              </div>
              <div className="flex min-h-12 items-center justify-between py-1">
                <span>Solves in this session</span>
                <span className="text-muted">{data.bSolvesComplete ? data.solves.length : "..."}</span>
              </div>
              <DisplayInfo />
              <div className="flex min-h-12 items-center justify-between py-1">
                <span>Unsaved changes</span>
                <span className={data.pending.length > 0 ? "text-holding" : "text-muted"}>{data.pending.length}</span>
              </div>
            </Section>

            <Section sTitle="Error log">
              <div className="flex gap-2 py-2">
                <button type="button" className="rounded-lg bg-surface-2 px-3 py-2 text-sm" onClick={() => void copyLog()}>
                  Copy
                </button>
                <button
                  type="button"
                  className="rounded-lg bg-surface-2 px-3 py-2 text-sm"
                  onClick={() => void getDataStore().clearErrorLog().then(() => setLogVersion((n) => n + 1))}
                >
                  Clear
                </button>
                {sCopyState && <span className="self-center text-sm text-muted">{sCopyState}</span>}
              </div>
              {aLog.length === 0 ? (
                <p className="py-2 text-sm text-muted">No errors recorded.</p>
              ) : (
                <ul className="max-h-80 overflow-y-auto py-2 font-mono text-xs select-text" data-testid="error-log">
                  {aLog.map((entry, i) => (
                    <li key={entry.nId ?? i} className="py-1 break-words">
                      <span className="text-muted">{formatDate(entry.createdAt)}</span> [{entry.source}] #{String(errorCode(entry.message)).padStart(4, "0")} {entry.message}
                    </li>
                  ))}
                </ul>
              )}
            </Section>
          </>
        )}
      </div>
    </PageMain>
  );
}
