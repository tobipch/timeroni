"use client";
import { useState, type ReactNode } from "react";
import { Modal } from "@/components/Modal";
import { CopyIcon, DotsHIcon, DotsVIcon, ExternalIcon, PlusSquareIcon, ShareIcon } from "@/components/Icons";
import { useData } from "@/lib/data/client";
import { chromeIntentUrl, type InstallTarget } from "@/lib/platform/installTarget";

/** A button name as it looks in the browser: grey chip, optional icon. */
function Key({ icon, children }: { icon?: ReactNode; children?: ReactNode }) {
  return (
    <span className="mx-0.5 inline-flex items-center gap-1 rounded-md bg-surface-2 px-1.5 py-px align-middle font-semibold">
      {icon}
      {children}
    </span>
  );
}

function Steps({ aSteps }: { aSteps: ReactNode[] }) {
  return (
    <ol className="mb-4 divide-y divide-surface-2 border-y border-surface-2" data-testid="install-steps">
      {aSteps.map((step, i) => (
        <li key={i} className="flex items-center gap-3 py-2.5 leading-snug">
          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-surface-2 text-[13px] font-semibold text-muted">{i + 1}</span>
          <span>{step}</span>
        </li>
      ))}
    </ol>
  );
}

const S_PRIMARY = "flex items-center justify-center gap-1.5 rounded-lg bg-accent px-4 py-2.5 font-semibold text-white";
const S_SECONDARY = "flex items-center justify-center gap-1.5 rounded-lg bg-surface-2 px-4 py-2.5 font-semibold text-accent-text";

function CopyLink() {
  const [sState, setState] = useState<string | null>(null);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(window.location.origin);
      setState("Link copied");
    } catch (error: unknown) {
      setState(`Copy failed: ${error instanceof Error ? error.message : String(error)}`);
    }
  };
  return (
    <button type="button" className={S_SECONDARY} onClick={() => void copy()}>
      <CopyIcon />
      {sState ?? "Copy link"}
    </button>
  );
}

const ADD_TO_HOME = (
  <>
    Tap <Key icon={<PlusSquareIcon />}>Add to Home Screen</Key> (scroll down if you don&apos;t see it)
  </>
);

const CHROME_MENU = (
  <>
    In Chrome, tap <Key icon={<DotsVIcon />} /> and then <Key>Install app</Key>
  </>
);

/** Solves of a browser stay in that browser: a note only when there are some. */
function DataNote({ sWhere }: { sWhere: string }) {
  const data = useData();
  if (data.solves.length === 0) return null;
  return (
    <p className="mb-4 rounded-lg bg-surface-2 px-3 py-2.5 text-[13px] leading-snug text-muted" data-testid="install-data-note">
      The solves you timed here stay in {sWhere}. To take them along, turn on WCA Sync in Settings first and sign in again in the installed app.
    </p>
  );
}

function guide(target: InstallTarget): { sTitle: string; body: ReactNode } | null {
  switch (target.kind) {
    case "android-chrome":
      return {
        sTitle: "Install Timeroni",
        body: (
          <Steps
            aSteps={[
              <>
                Tap <Key icon={<DotsVIcon />} /> at the top right
              </>,
              <>
                Tap <Key>Install app</Key> (or <Key>Add to Home screen</Key>)
              </>,
              <>Open Timeroni from your home screen</>,
            ]}
          />
        ),
      };
    case "android-other": {
      const bApp = target.sBrowser === "this app" || /Instagram|Facebook|TikTok|Snapchat|LinkedIn|LINE/.test(target.sBrowser);
      return {
        sTitle: "Install Timeroni",
        body: (
          <>
            <p className="mb-3 text-sm text-muted">
              {bApp ? `Timeroni was opened inside ${target.sBrowser}. Apps can only be installed from Chrome.` : `${target.sBrowser.replace(/^t/, "T")} can't install Timeroni as an app. Chrome can.`}
            </p>
            <Steps
              aSteps={[
                <>
                  Tap <b>Open in Chrome</b> below
                </>,
                CHROME_MENU,
                <>Open Timeroni from your home screen</>,
              ]}
            />
            <DataNote sWhere={target.sBrowser} />
            <div className="flex flex-col gap-2">
              <a className={S_PRIMARY} href={chromeIntentUrl(window.location.host)}>
                <ExternalIcon />
                Open in Chrome
              </a>
              <CopyLink />
            </div>
          </>
        ),
      };
    }
    case "ios-safari": {
      let aSteps: ReactNode[];
      if (target.bMenuShare)
        aSteps = [
          <>
            Tap <Key icon={<DotsHIcon />} /> at the bottom right
          </>,
          <>
            Tap <Key icon={<ShareIcon />}>Share</Key>
          </>,
          ADD_TO_HOME,
          <>
            Leave <b>Open as Web App</b> on and tap <b>Add</b>
          </>,
        ];
      else
        aSteps = [
          <>
            Tap <Key icon={<ShareIcon />} /> {target.bIpad ? "at the top right" : "at the bottom"}
          </>,
          ADD_TO_HOME,
          <>
            Tap <b>Add</b>
          </>,
        ];
      return {
        sTitle: "Add to Home Screen",
        body: (
          <>
            <p className="mb-3 text-sm text-muted">On {target.bIpad ? "iPad" : "iPhone"}, Timeroni becomes an app through the Home Screen.</p>
            <Steps aSteps={aSteps} />
            <DataNote sWhere="Safari" />
          </>
        ),
      };
    }
    case "ios-browser":
      return {
        sTitle: "Add to Home Screen",
        body: (
          <>
            <p className="mb-3 text-sm text-muted">Timeroni becomes an app through the Home Screen.</p>
            <Steps
              aSteps={[
                target.sBrowser === "Chrome" ? (
                  <>
                    Tap <Key icon={<ShareIcon />} /> next to the address bar
                  </>
                ) : (
                  <>
                    Open the {target.sBrowser} menu and tap <Key icon={<ShareIcon />}>Share</Key>
                  </>
                ),
                ADD_TO_HOME,
                <>
                  Tap <b>Add</b>
                </>,
              ]}
            />
            <DataNote sWhere={target.sBrowser} />
          </>
        ),
      };
    case "ios-inapp":
      return {
        sTitle: "Open in Safari",
        body: (
          <>
            <p className="mb-3 text-sm text-muted">Timeroni was opened inside {target.sApp}. It can only be added to the Home Screen from Safari.</p>
            <Steps
              aSteps={[
                <>
                  Tap <Key icon={<DotsHIcon />} /> (usually at the top right)
                </>,
                <>
                  Tap <Key>Open in external browser</Key> or <Key>Open in Safari</Key>
                </>,
                <>In Safari, follow the steps shown there</>,
              ]}
            />
            <div className="flex flex-col gap-2">
              <CopyLink />
            </div>
          </>
        ),
      };
    case "mac-safari":
      return {
        sTitle: "Install Timeroni",
        body: (
          <Steps
            aSteps={[
              <>
                In the menu bar, click <Key>File</Key>
              </>,
              <>
                Click <Key>Add to Dock</Key>
              </>,
              <>
                Click <b>Add</b>
              </>,
            ]}
          />
        ),
      };
    default:
      return null;
  }
}

/** Step-by-step install guide for exactly this browser (banner tap and the Settings row). */
export function InstallGuide({ target, bOpen, onClose }: { target: InstallTarget; bOpen: boolean; onClose: () => void }) {
  const content = bOpen ? guide(target) : null;
  return (
    <Modal sTitle={content?.sTitle ?? "Install Timeroni"} bOpen={bOpen && content !== null} onClose={onClose}>
      <div data-testid="install-guide">{content?.body}</div>
    </Modal>
  );
}
