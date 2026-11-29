import { useEffect, useRef } from "react";
import { useWorkspace } from "./app/WorkspaceContext";
import { AppShell } from "./components/AppShell";
import { ModalRouter } from "./features/forms/ModalRouter";
import { SearchOverlay, SearchShortcut } from "./components/SearchOverlay";
import { Icon } from "./components/Icon";
import { PublicPage } from "./pages/PublicPage";

function Toast() {
  const { toast } = useWorkspace();
  if (!toast) return null;
  return <div id="toastRoot" aria-live="assertive"><div className={`toast ${toast.bad ? "error" : ""}`}><Icon name={toast.bad ? "close" : "check"} size={17} /><span>{toast.message}</span></div></div>;
}

function WorkspaceApp() {
  const { state, booting, searchOpen, openAuth } = useWorkspace();
  const handledHash = useRef(false);
  useEffect(() => {
    if (!booting && !state.user && window.location.hash === "#signin" && !handledHash.current) {
      handledHash.current = true;
      openAuth("signin");
    }
  }, [booting, state.user, openAuth]);
  if (booting || (state.loading && !state.user)) return <div className="loading"><div className="stack" style={{ justifyItems: "center", gap: 14 }}><div className="spinner"></div><span>Preparing your learning workspace…</span></div></div>;
  return <>{state.user ? <><SearchShortcut /><AppShell /></> : <PublicPage />}<ModalRouter />{searchOpen && state.user && <SearchOverlay />}<Toast /></>;
}

export default function App() {
  return <WorkspaceApp />;
}
