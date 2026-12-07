import type { MetadataRoute } from "next";
import { S_SHARE_ACTION, S_SHARE_FIELD } from "@/lib/pwa/shareTarget";

const A_SHORTCUT_ICONS = [{ src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" }];

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Timeroni",
    short_name: "Timeroni",
    description: "Speedcubing timer",
    id: "/",
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "any",
    background_color: "#000000",
    theme_color: "#000000",
    categories: ["sports", "utilities"],
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    // Long press on the home screen icon (Android; iOS has no PWA shortcuts).
    shortcuts: [
      { name: "Cube Battle", url: "/tools?tool=battle", icons: A_SHORTCUT_ICONS },
      { name: "Manchester Prestige", url: "/tools?tool=prestige", icons: A_SHORTCUT_ICONS },
      { name: "Stats", url: "/stats", icons: A_SHORTCUT_ICONS },
      { name: "Times", url: "/times", icons: A_SHORTCUT_ICONS },
    ],
    // "Share to Timeroni" for backups (Android; the service worker takes the POST, see lib/pwa/shareTarget.ts).
    share_target: {
      action: S_SHARE_ACTION,
      method: "POST",
      enctype: "multipart/form-data",
      params: { files: [{ name: S_SHARE_FIELD, accept: ["application/json", "text/plain", ".json", ".txt"] }] },
    },
  };
}
