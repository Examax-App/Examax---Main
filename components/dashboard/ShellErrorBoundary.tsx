"use client";

import { Component } from "react";
import { ErrorScreen } from "@/components/dashboard/ErrorScreen";

/**
 * The panel's last line: if the shell itself fails (where app/dashboard/
 * error.tsx cannot reach), the same error screen on its own, without the
 * shell — never Next's default page, and only for the dashboard.
 */
export class ShellErrorBoundary extends Component<{ children: React.ReactNode }, { error: (Error & { digest?: string }) | null }> {
  state: { error: (Error & { digest?: string }) | null } = { error: null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    return (
      <main className="min-h-dvh bg-white">
        <ErrorScreen title="Coś poszło nie tak" line="Nie udało się wczytać panelu. Twoje postępy są zapisane." reset={() => this.setState({ error: null })} digest={error.digest ?? error.message} />
      </main>
    );
  }
}
