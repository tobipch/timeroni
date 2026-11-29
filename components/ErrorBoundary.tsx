"use client";
import { Component, type ReactNode } from "react";

interface Props {
  name: string;
  children: ReactNode;
  /** Compact fallback for small areas. */
  bCompact?: boolean;
}

interface State {
  error: Error | null;
}

/** Keeps a failing area from taking down the rest of the screen (especially the timer). */
export class ErrorBoundary extends Component<Props, State> {
  override state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  override componentDidCatch(error: Error): void {
    console.error(`[${this.props.name}]`, error);
  }

  override render(): ReactNode {
    if (!this.state.error) return this.props.children;
    return (
      <div role="alert" className="rounded-lg bg-surface-2 p-3 text-sm text-muted">
        {this.props.bCompact ? `${this.props.name} failed.` : `${this.props.name} failed: ${this.state.error.message}`}{" "}
        <button type="button" className="underline" onClick={() => this.setState({ error: null })}>
          Retry
        </button>
      </div>
    );
  }
}
