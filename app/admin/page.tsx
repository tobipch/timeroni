import type { Metadata } from "next";
import { AdminScreen } from "@/components/admin/AdminScreen";

export const metadata: Metadata = { title: "Admin - Timeroni", robots: { index: false } };

export default function Page() {
  return <AdminScreen />;
}
