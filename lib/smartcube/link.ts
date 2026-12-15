/**
 * What the smart cube bundle (scripts/smartcube-entry.ts, built into public/vendor/smartcube/) hands to the
 * app: one shape for every brand, so the app never imports the Bluetooth libraries itself.
 */

/** t: performance.now() time the turn arrived (missed turns the library recovered later carry the arrival time too). */
export type CubeLinkEvent =
  | { type: "move"; sMove: string; t: number }
  /** The cube reported its whole state; only "solved or not" is used. */
  | { type: "state"; bSolved: boolean }
  | { type: "battery"; nPercent: number }
  | { type: "disconnect" };

export interface CubeLink {
  sName: string;
  /** The MAC address that worked (remembered for the next connection), or null. */
  sMac: string | null;
  /** Asks the cube for its state (answered with a "state" event where the cube can). */
  requestState(): Promise<void>;
  /** Tells the cube it is solved now. */
  resetSolved(): Promise<void>;
  disconnect(): void;
}

export type CubeBrand = "gan" | "moyu";

/** Asked when the library cannot find the cube's MAC address by itself (GAN cubes in most browsers). */
export type MacProvider = (sDeviceName: string) => Promise<string | null>;

export interface SmartCubeModule {
  connectCube(brand: CubeBrand, onEvent: (event: CubeLinkEvent) => void, macProvider: MacProvider): Promise<CubeLink>;
}
