import { useWorkspace } from "./app/WorkspaceContext";
import { AppShell } from "./components/AppShell";
import { SearchOverlay, SearchShortcut } from "./components/SearchOverlay";
import { needsStudentOnboarding } from "./domain/lms";
import { ModalRouter } from "./features/forms/ModalRouter";
import { AuthPage } from "./pages/AuthPage";
import { OnboardingPage } from "./pages/OnboardingPage";
import { PublicPage } from "./pages/PublicPage";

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
    <>
      {body}
      <ModalRouter />
      <SearchOverlay />
      <SearchShortcut />
      <Toast />
    </>
  );
}
