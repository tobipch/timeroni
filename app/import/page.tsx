import type { Metadata } from "next";
import { ImportScreen } from "@/components/export/ImportScreen";

export const metadata: Metadata = { title: "Import Sessions - Timeroni" };

export default function Page() {
  return <ImportScreen />;
}
