import { Component, type ErrorInfo, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, LayoutDashboard, RotateCcw } from 'lucide-react';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  error: Error | null;
}

/**
 * Catches render-time errors in the routed content so a broken page shows a
 * recoverable fallback instead of unmounting the whole app. Event-handler and
 * async errors are not caught here; they keep using toasts and error panels.
 * Remounting with a new `key` (the route path) resets the boundary.
 */
export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  override state: ErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { error };
  }

  override componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Unhandled render error', error, info.componentStack);
  }

  override render() {
    const { error } = this.state;
    if (!error) return this.props.children;

    return (
      <div
        role="alert"
        className="flex flex-col items-start gap-3 rounded-xl border border-red-500/25 bg-red-500/10 p-5 text-red-100"
      >
        <div className="flex items-center gap-2 font-semibold">
          <AlertTriangle className="h-5 w-5 shrink-0 text-red-300" aria-hidden />
          Something went wrong on this page
        </div>
        <p className="text-sm text-red-200/90">
          The rest of the Security Center is still available. Reload the page, or head back to the
          dashboard and try another route.
        </p>
        <p className="max-w-full break-words font-mono text-xs text-red-200/80">{error.message}</p>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-red-400/40 bg-red-500/15 px-3 py-1.5 text-sm font-medium text-red-100 transition hover:bg-red-500/25 focus:outline-none focus:ring-2 focus:ring-red-400/60"
          >
            <RotateCcw className="h-4 w-4" aria-hidden />
            Reload
          </button>
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-600 bg-slate-800/80 px-3 py-1.5 text-sm font-medium text-slate-100 transition hover:border-slate-500 hover:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-slate-400/60"
          >
            <LayoutDashboard className="h-4 w-4" aria-hidden />
            Back to dashboard
          </Link>
        </div>
      </div>
    );
  }
}
