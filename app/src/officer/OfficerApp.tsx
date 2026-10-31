import { useEffect, useState } from "react";
import "./officer.css";
import { getSession, logout, USE_MOCK } from "./api";
import Login from "./Login";
import Inbox from "./Inbox";
import Detail from "./Detail";
import Activity from "./Activity";
import { Logo } from "../icons";

// Self-contained officer area. Mount it at /officer (see README). Navigation uses the URL hash
// (#/inbox, #/app/<id>) so it works with or without react-router and the browser Back button works.
type View = { name: "inbox" } | { name: "activity" } | { name: "detail"; id: string };

function readHash(): View {
  if (window.location.hash.startsWith("#/officer/activity")) return { name: "activity" };
  const m = window.location.hash.match(/^#\/officer\/app\/([^/]+)/);
  return m ? { name: "detail", id: decodeURIComponent(m[1]) } : { name: "inbox" };
}

export default function OfficerApp() {
  const [loggedIn, setLoggedIn] = useState(() => !!getSession());
  const [view, setView] = useState<View>(readHash);
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    const onHash = () => setView(readHash());
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3500);
    return () => clearTimeout(t);
  }, [toast]);

  const goInbox = (message?: string) => {
    if (message) setToast(message);
    window.location.hash = "#/officer";
  };
  const openApp = (id: string) => {
    window.location.hash = `#/officer/app/${encodeURIComponent(id)}`;
  };

  if (!loggedIn) return <Login onDone={() => setLoggedIn(true)} />;

  return (
    <div className="ofc">
      <header className="ofc-top">
        <button className="ofc-brand" onClick={() => goInbox()}>
          <Logo size={28} onDark /> Namma Ooru <span>· Officer</span>
        </button>
        <nav className="ofc-nav">
          <button className={view.name === "activity" ? "ofc-navbtn" : "ofc-navbtn ofc-navbtn-on"} onClick={() => goInbox()}>Applications</button>
          <button className={view.name === "activity" ? "ofc-navbtn ofc-navbtn-on" : "ofc-navbtn"} onClick={() => (window.location.hash = "#/officer/activity")}>Activity log</button>
        </nav>
        <div className="ofc-top-right">
          {USE_MOCK && <span className="ofc-chip ofc-chip-grey">Demo data</span>}
          <span className="ofc-muted">{getSession()?.email}</span>
          <button
            className="ofc-btn ofc-btn-ghost"
            onClick={() => {
              logout();
              setLoggedIn(false);
            }}
          >
            Log out
          </button>
        </div>
      </header>

      <main className="ofc-main">
        {view.name === "inbox" ? (
          <Inbox onOpen={openApp} />
        ) : view.name === "activity" ? (
          <Activity />
        ) : (
          <Detail id={view.id} onBack={() => goInbox()} onDecided={goInbox} onAuthLost={() => setLoggedIn(false)} />
        )}
      </main>

      {toast && (
        <div className="ofc-toast" role="status">
          {toast}
        </div>
      )}
    </div>
  );
}
