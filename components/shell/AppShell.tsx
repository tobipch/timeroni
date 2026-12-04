"use client";
import { useEffect, type ReactNode } from "react";
import { startSync } from "@/lib/sync/client";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { AppNav } from "./AppNav";
import { BackgroundLayer } from "./BackgroundLayer";
import { DataBanners } from "./DataBanners";
import { InstallHint } from "./InstallHint";
import { PageTransition } from "./PageTransition";
import { useAppearance } from "./useAppearance";
import { useSessionValuesMigration } from "./useSessionValuesMigration";

export function AppShell({ children }: { children: ReactNode }) {
  useAppearance();
  useSessionValuesMigration();
  // Optional WCA account sync (Phase 6): without sign-in nothing leaves the device.
  useEffect(() => startSync(), []);
  return (
    <>
      <ErrorBoundary name="Background">
        <BackgroundLayer />
      </ErrorBoundary>
      <ErrorBoundary name="Status">
        <DataBanners />
        <InstallHint />
      </ErrorBoundary>
      <PageTransition>{children}</PageTransition>
      <AppNav />
    </>
  );
}
