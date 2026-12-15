// Bundled by scripts/build-cubing.mjs into public/vendor/smartcube/ and loaded only when a smart cube is
// connected. GAN cubes go through gan-web-bluetooth, MoYu cubes through btcube-web (both MIT, the same
// libraries algfolded uses). Both ask the browser for the device themselves; lib/platform/smartCube.ts has
// already picked it in the tap handler and hands it over (see there).
import { connectSmartCube } from "btcube-web";
import { connectGanCube } from "gan-web-bluetooth";
import type { CubeBrand, CubeLink, CubeLinkEvent, MacProvider } from "../lib/smartcube/link";

const S_SOLVED_FACELETS = "UUUUUUUUURRRRRRRRRFFFFFFFFFDDDDDDDDDLLLLLLLLLBBBBBBBBB";

async function connectGan(onEvent: (event: CubeLinkEvent) => void, macProvider: MacProvider): Promise<CubeLink> {
  // The library first tries the cube's advertisement; only its last resort asks the user.
  const conn = await connectGanCube(async (device, bFallback) => (bFallback ? macProvider(device.name ?? "") : null));
  const subscription = conn.events$.subscribe((event) => {
    switch (event.type) {
      case "MOVE":
        onEvent({ type: "move", sMove: event.move, t: event.localTimestamp ?? performance.now() });
        break;
      case "FACELETS":
        onEvent({ type: "state", bSolved: event.facelets === S_SOLVED_FACELETS });
        break;
      case "BATTERY":
        onEvent({ type: "battery", nPercent: event.batteryLevel });
        break;
      case "DISCONNECT":
        onEvent({ type: "disconnect" });
        break;
      default:
        break;
    }
  });
  return {
    sName: conn.deviceName,
    sMac: conn.deviceMAC,
    requestState: () => conn.sendCubeCommand({ type: "REQUEST_FACELETS" }),
    resetSolved: () => conn.sendCubeCommand({ type: "REQUEST_RESET" }),
    disconnect: () => {
      subscription.unsubscribe();
      void conn.disconnect();
    },
  };
}

async function connectMoyu(onEvent: (event: CubeLinkEvent) => void, macProvider: MacProvider): Promise<CubeLink> {
  let sAskedMac: string | null = null;
  const cube = await connectSmartCube(async (device) => {
    sAskedMac = await macProvider(device.name ?? "");
    // The library has no way to cancel here; a wrong address simply never connects.
    return sAskedMac ?? "00:00:00:00:00:00";
  });
  const aSubscriptions = [
    cube.events.moves.subscribe((event) => onEvent({ type: "move", sMove: event.move, t: event.localTimestamp ?? performance.now() })),
    cube.events.state.subscribe((event) =>
      onEvent({ type: "state", bSolved: event.pattern.experimentalIsSolved({ ignorePuzzleOrientation: true, ignoreCenterOrientation: true }) }),
    ),
    cube.events.info.subscribe((event) => {
      if (event.type === "battery") onEvent({ type: "battery", nPercent: event.battery });
    }),
  ];
  const onGone = () => onEvent({ type: "disconnect" });
  cube.device.addEventListener("gattserverdisconnected", onGone);
  const command = (sName: string) => cube.commands[sName]?.() ?? Promise.resolve();
  return {
    sName: cube.device.name ?? "MoYu",
    sMac: sAskedMac,
    requestState: () => command("freshState"),
    resetSolved: () => command("sync"),
    disconnect: () => {
      for (const subscription of aSubscriptions) subscription.unsubscribe();
      cube.device.removeEventListener("gattserverdisconnected", onGone);
      void command("disconnect");
    },
  };
}

export function connectCube(brand: CubeBrand, onEvent: (event: CubeLinkEvent) => void, macProvider: MacProvider): Promise<CubeLink> {
  return brand === "gan" ? connectGan(onEvent, macProvider) : connectMoyu(onEvent, macProvider);
}
