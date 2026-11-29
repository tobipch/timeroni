import type { Metadata } from "next";
import { ToolsScreen } from "@/components/tools/ToolsScreen";

export const metadata: Metadata = { title: "Tools - Timeroni" };

export default function Page() {
  return <ToolsScreen />;
}
