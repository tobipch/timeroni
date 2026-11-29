"use client";
import type { ReactNode } from "react";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { AppNav } from "./AppNav";
import { DataBanners } from "./DataBanners";
import { InstallHint } from "./InstallHint";
import { useAppearance } from "./useAppearance";

export function AppShell({ children }: { children: ReactNode }) {
  useAppearance();
  return (
    <>
      <ErrorBoundary name="Status">
        <DataBanners />
        <InstallHint />
      </ErrorBoundary>
      {children}
      <AppNav />
    </>
  );
}
