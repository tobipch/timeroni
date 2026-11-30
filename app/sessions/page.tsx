import type { Metadata } from "next";
import { SessionsScreen } from "@/components/session/SessionsScreen";

export const metadata: Metadata = { title: "Sessions - Timeroni" };

export default function Page() {
  return <SessionsScreen />;
}
