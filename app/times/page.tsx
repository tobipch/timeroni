import type { Metadata } from "next";
import { TimesScreen } from "@/components/times/TimesScreen";

export const metadata: Metadata = { title: "Times - Timeroni" };

export default function Page() {
  return <TimesScreen />;
}
