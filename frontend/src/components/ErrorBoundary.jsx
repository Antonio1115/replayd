import { Component } from "react";
import { TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";

/** Tell the server about a crash (it logs it, and forwards it to Sentry if that's set up). */
export function reportError(error, path = window.location.pathname) {
  try {
    fetch("/api/client-errors", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        message: String(error?.message || error).slice(0, 500),
        stack: String(error?.stack || "").slice(0, 4000),
        path: path.slice(0, 300),
      }),
      keepalive: true,
    }).catch(() => {});
  } catch {
    // Reporting must never cause a second error.
  }
}

/** If a page crashes, show a way out instead of a blank screen. `resetKey` (the URL) clears it. */
export default class ErrorBoundary extends Component {
  state = { error: null };

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error) {
    reportError(error);
  }

  componentDidUpdate(previous) {
    if (this.state.error && previous.resetKey !== this.props.resetKey) this.setState({ error: null });
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="grid justify-items-center gap-3 rounded-xl border border-dashed bg-card/50 px-6 py-12 text-center">
        <TriangleAlert className="size-8 text-primary/70" />
        <h1 className="text-lg font-bold tracking-tight">Something went wrong on this page</h1>
        <p className="max-w-sm text-sm text-muted-foreground">
          We've been told about it. Try again, or head back home.
        </p>
        <div className="flex gap-2">
          <Button onClick={() => window.location.reload()}>Try again</Button>
          <Button variant="secondary" onClick={() => (window.location.href = "/")}>
            Go home
          </Button>
        </div>
      </div>
    );
  }
}
