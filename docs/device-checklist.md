# Real device checklist

Playwright cannot fully emulate iOS touch, service workers in WebKit or real audio. Go through this
list on a real iPhone (installed as PWA via Share > Add to Home Screen) and a real Android phone
(Chrome, installed via the install prompt or menu > Install app). Mark each item per device.

Last updated: Phase 4 (plus gestures and the new timer layout).

## Install and start
- [ ] Android: Chrome offers "Install app"; the installed app opens without browser UI.
- [ ] iPhone: Add to Home Screen shows the Timeroni icon and name; the app opens full screen.
- [ ] The icon looks right on the home screen (Android: also with a round/squircle mask).
- [ ] The status bar area is dark and the content is not hidden behind the notch / Dynamic Island.
- [ ] Before installing on iPhone: the "Add to Home Screen" hint appears on the timer, Dismiss hides it for good.

## Timer (touch)
- [ ] Hold: time turns red, after the hold time green; releasing starts the timer.
- [ ] Releasing too early does not start.
- [ ] Touching anywhere while running stops immediately (on touch, not on release).
- [ ] Keeping the finger down after the stop and holding longer does not start a new solve.
- [ ] Two fingers: a second finger aborts a hold; any finger stops a running timer.
- [ ] No zoom (double tap, pinch), no text selection, no magnifier or context menu on long press.
- [ ] No bounce or pull-to-refresh when swiping on the timer.
- [ ] Haptics on Android at ready/start/stop (iPhone has none, that is expected).
- [ ] Screen stays on during a long solve (wake lock); also after switching apps and back.
- [ ] Switching apps during a solve and coming back: the final time is correct.

## Gestures (timer standing still)
- [ ] Swipe left: the shown solve is deleted; "Undo" brings it back.
- [ ] Swipe right: a new scramble appears; the timer does not start.
- [ ] Swipe down: the bar OK / +2 / DNF / Delete / Comment appears; swipe up or a tap hides it.
- [ ] A slightly shaky hold still starts normally (no accidental swipe); a real swipe never starts the timer.

## Inspection and sound
- [ ] Inspection on: first tap starts 15 s inspection; warnings at 8 s and 12 s.
- [ ] Voice ("Eight seconds", "Twelve seconds") is audible; with the silent switch on (iPhone) the
      visual warning still appears.
- [ ] Beep mode works; Off mode is silent.

## Offline (installed app)
- [ ] Open the app once online, then enable airplane mode and close the app completely.
- [ ] Start the app in airplane mode: timer, scramble and scramble image work.
- [ ] Solves made offline are saved (still there after closing and reopening).
- [ ] Times, Stats and Settings open offline.

## Updates
- [ ] After a new deployment, reopening the app shows "A new version of Timeroni is available".
- [ ] The banner never appears during a solve; Reload switches to the new version.

## Rotation and layout
- [ ] Installed app: the tab bar sits directly above the home indicator, no big empty gap below it.
- [ ] Portrait and landscape: time centred, scramble readable, navigation reachable.
- [ ] The time does not jump when the scramble, actions or statistics appear.

## Data safety
- [ ] Settings > Storage shows "Persistent storage: yes" on the installed app (Android usually yes;
      iOS may report no - that is why installing matters there).

## Appearance
- [ ] Light and dark mode follow the system; Settings > Appearance override switches instantly and
      survives a restart without a flash of the other theme.
- [ ] Installed iOS app in light mode: check the status bar (style "black" is fixed in the manifest
      metadata; if the black strip looks wrong in light mode, decide between "default" and "black").
- [ ] Background image on the timer only: open the timer, then Times: the status bar has the page's background
      colour, not a colour of the picture.
- [ ] Tab bar sits directly above the home indicator; selected tab shows the filled icon and capsule.
- [ ] If there is a gap under the tab bar of the installed app: remove the app from the Home Screen and
      add it again (iOS keeps the status bar style from the time of installation), then compare
      Settings > Storage > Display ("installed", viewport height vs screen height, safe areas).

## Export (Sessions > Export)
- [ ] Installed iOS / Android app: Confirm Export opens the share sheet; "Save to Files" stores every
      chosen file; closing the sheet returns to "Select Export Types" without an error.
- [ ] Desktop browser: the files are downloaded (one per format; several CSV sessions as one zip).
- [ ] "Timeroni Export.ods" opens in Excel, Google Sheets, Numbers and LibreOffice: one sheet per
      session, Time as a number, Date as a date.
- [ ] "Timeroni Export (csTimer).json" imports into csTimer (Export > Import from file).

## Import (Sessions > Import & Export > Import Sessions)
- [ ] iOS: "Choose File" opens the Files picker; a csTimer export (.txt) and a Timeroni backup (.json)
      can be chosen and show the preview.
- [ ] A real csTimer export (all sessions) imports with the right puzzles; importing it again shows
      only duplicates ("Nothing new to import").
- [ ] Backup reminder: appears 30 days after the first use (with solves); "Back Up Now" opens the
      share sheet with "Timeroni Backup.json".

## WCA login and sync (after the Vercel environment variables are set)
- [ ] Settings > Account > "Sign in with WCA" opens the WCA page, asks for the public profile only and
      comes back to Settings with name, WCA ID and avatar.
- [ ] Installed iOS app: the sign-in works (it may open in Safari; then sign in once more in the app).
- [ ] Two devices: a solve on one appears on the other after "Sync Now" or after reopening the app;
      a delete moves it to the trash there; a changed setting (e.g. hold time) comes across.
- [ ] Airplane mode: status "Offline"; solves are kept and sync after reconnecting.
- [ ] Sign Out: the times stay on the device; the card offers sign-in again.

## Time Trend sheet (Stats > Time Trend)
- [ ] Touch: dragging on the chart moves the marker without scrolling; the head follows, the list row too; the marker
      stays after lifting the finger; tapping the head opens the solve, closing it returns to the chart.
- [ ] Changing the period and tapping a list row zoom smoothly; only the list scrolls.

## Friends and Battle royale

- [ ] Two phones that are friends: the other timer counts live, a PB and a message show on the line, a locked phone is
      online again a few seconds after unlocking.
- [ ] Hidden: the other phone shows only the name, at once.
- [ ] Challenge and accept: both are in the race without a code, it starts by itself.
- [ ] Three phones in a Battle royale: every phone gets the same scramble, the next round starts by itself.

## Accessibility
- [ ] VoiceOver (iOS) / TalkBack: the tab bar, session pill, scramble and session cards read their
      visible text; the timer can be started with a double tap and hold.
- [ ] Pinch zoom works on Times, Stats, Sessions and Settings; the timer screen does not zoom.
- [ ] Larger text (Safari text size) keeps the timer and stats cards readable.
