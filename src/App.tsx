import { Component, type ErrorInfo, type ReactNode } from "react";
import { useWorkspace } from "./app/WorkspaceContext";
import { AppShell } from "./components/AppShell";
import { SearchOverlay, SearchShortcut } from "./components/SearchOverlay";
import { needsStudentOnboarding } from "./domain/lms";
import { ModalRouter } from "./features/forms/ModalRouter";
import { AuthPage } from "./pages/AuthPage";
import { OnboardingPage } from "./pages/OnboardingPage";
import { PublicPage } from "./pages/PublicPage";

class AppErrorBoundary extends Component<
  { children: ReactNode },
  { hasError: boolean; message: string }
> {
  state = { hasError: false, message: "" };

  static getDerivedStateFromError(error: Error) {
    return { hasError: true, message: error?.message || "Unexpected rendering error." };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("EduVance UI error:", error, info.componentStack);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-[#f6f8f6] px-4">
          <div className="max-w-md w-full rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-4 text-center">
            <h1 className="text-lg font-bold text-slate-900">Something interrupted your view</h1>
            <p className="text-xs text-slate-600 leading-relaxed">
              Your session is safe. Reload the workspace to continue from where you left off.
            </p>
            {this.state.message && (
              <p className="text-[11px] font-mono text-slate-500 bg-slate-50 rounded-lg p-2 break-words">
                {this.state.message}
              </p>
            )}
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="w-full h-10 rounded-xl bg-emerald-900 text-white text-xs font-semibold hover:bg-emerald-800 transition-colors"
            >
              Reload EduVance
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

function Toast() {
  const { toast } = useWorkspace();
  if (!toast) return null;
  return (
    <div
      role="status"
      aria-live="polite"
      className={`fixed bottom-5 right-5 z-50 max-w-sm rounded-xl px-4 py-3 text-xs font-semibold shadow-lg border ${
        toast.bad
          ? "bg-red-950 text-red-50 border-red-800"
          : "bg-emerald-950 text-lime-200 border-emerald-800"
      }`}
    >
      {toast.message}
    </div>
  );
}

export default function App() {
  const { state, booting, authPageOpen } = useWorkspace();

  let body;
  if (booting) {
    body = (
      <div className="min-h-screen flex flex-col items-center justify-center gap-3 bg-[#f6f8f6] text-sm text-slate-600">
        <div className="w-8 h-8 rounded-full border-2 border-slate-200 border-t-emerald-800 animate-spin" />
        <span>Loading EduVance...</span>
      </div>
    );
  } else if (authPageOpen || (state.user && state.authMode === "recovery")) {
    body = <AuthPage />;
  } else if (state.user) {
    if (state.loading && !state.profile) {
      body = (
        <div className="min-h-screen flex flex-col items-center justify-center gap-3 bg-[#f6f8f6] text-sm text-slate-600">
          <div className="w-8 h-8 rounded-full border-2 border-slate-200 border-t-emerald-800 animate-spin" />
          <span>Loading your student profile...</span>
        </div>
      );
    } else if (needsStudentOnboarding(state.profile, state.user.email)) {
      body = <OnboardingPage />;
    } else {
      body = <AppShell />;
    }
  } else {
    body = <PublicPage />;
  }

  return (
    <AppErrorBoundary>
      {body}
      <ModalRouter />
      <SearchOverlay />
      <SearchShortcut />
      <Toast />
    </AppErrorBoundary>
  );
}
