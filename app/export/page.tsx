import type { Metadata } from "next";
import { ExportScreen } from "@/components/export/ExportScreen";

export const metadata: Metadata = { title: "Export Sessions - Timeroni" };

export default function Page() {
  return <ExportScreen />;
}
