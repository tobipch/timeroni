"use client";
import { useEffect, type ReactNode } from "react";
import { getDataStore } from "@/lib/data/client";
import { startSync } from "@/lib/sync/client";
import { startSignals } from "@/lib/signals/collect";
import { startVitals } from "@/lib/vitals/collect";
import { ChristmasGate } from "@/components/christmas/ChristmasGate";
import { OfficialPrGate } from "@/components/official/OfficialPrGate";
import { FriendsGate } from "@/components/friends/FriendsGate";
import { RecapGate } from "@/components/recap/RecapGate";
import { FeedbackHint } from "@/components/feedback/FeedbackHint";
import { StarsGate } from "@/components/stars/StarsGate";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { AppNav } from "./AppNav";
import { BackgroundLayer } from "./BackgroundLayer";
import { DataBanners } from "./DataBanners";
import { InstallHint } from "./InstallHint";
import { PageTransition } from "./PageTransition";
import { SetupHint } from "./SetupHint";
import { StatusBarRefresh } from "./StatusBarRefresh";
import { useAppearance } from "./useAppearance";
import { useSessionValuesMigration } from "./useSessionValuesMigration";

export function AppShell({ children }: { children: ReactNode }) {
  useAppearance();
  useSessionValuesMigration();
  // Optional WCA account sync (Phase 6): without sign-in no solves or settings leave the device.
  useEffect(() => startSync(), []);
  // Anonymous counts of errors and friction, for the admin page (user request).
  useEffect(() => startSignals(), []);
  // Anonymous speed numbers of the visit (speed proposal V7): no account, no device id, no solves.
  useEffect(() => {
    startVitals(() => {
      const snapshot = getDataStore().getSnapshot();
      return snapshot.bSolvesComplete ? snapshot.solves.length : null;
    });
  }, []);
  return (
    <>
      <ErrorBoundary name="Background">
        <BackgroundLayer />
      </ErrorBoundary>
      <ErrorBoundary name="Status">
        <DataBanners />
        <InstallHint />
        <SetupHint />
        <FeedbackHint />
      </ErrorBoundary>
      <PageTransition>{children}</PageTransition>
      <AppNav />
      <StatusBarRefresh />
      <StarsGate />
      <ErrorBoundary name="Friends">
        <FriendsGate />
      </ErrorBoundary>
      <ErrorBoundary name="Christmas">
        <ChristmasGate />
      </ErrorBoundary>
      <ErrorBoundary name="Recap">
        <RecapGate />
      </ErrorBoundary>
      <ErrorBoundary name="Official PRs">
        <OfficialPrGate />
      </ErrorBoundary>
    </>
  );
}
