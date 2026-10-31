import { useEffect, useState } from "react";
import "./officer.css";
import { getSession, HOME, logout, USE_MOCK } from "./api";
import Login from "./Login";
import Inbox from "./Inbox";
import Detail from "./Detail";
import Activity from "./Activity";
import { Logo } from "../icons";
import { adminApi } from "../admin/api";
import { AdminDashboard, DepartmentDetail, Departments, Officers, SuperOverview } from "../admin/Views";
import type { StaffRole } from "./types";

// Staff area: one login, three roles. URL hash decides the screen; the ROUTE GUARD below makes sure
// each role only opens its own area:  #/officer/...  #/admin/...  #/superadmin/...
// (The backend checks the role again on every call, and the database checks it a third time.)
type Area = "officer" | "admin" | "superadmin";
type Route = { area: Area; view: string; id?: string };

function readHash(): Route {
  const [area = "officer", view = "", id] = window.location.hash.replace(/^#\/?/, "").split("/");
  return { area: (["officer", "admin", "superadmin"].includes(area) ? area : "officer") as Area, view, id: id && decodeURIComponent(id) };
}
const goto = (path: string) => { window.location.hash = "#/" + path; };

const NAV: Record<Area, { view: string; label: string }[]> = {
  officer: [{ view: "", label: "Applications" }, { view: "activity", label: "Activity log" }],
  admin: [{ view: "", label: "Dashboard" }, { view: "officers", label: "Officers" }, { view: "activity", label: "Activity log" }],
  superadmin: [{ view: "", label: "Overview" }, { view: "departments", label: "Departments" }, { view: "activity", label: "Activity log" }],
};
const TITLE: Record<Area, string> = { officer: "Officer", admin: "Admin", superadmin: "Super admin" };

export default function OfficerApp() {
  const [session, setSession] = useState(getSession);
  const [route, setRoute] = useState<Route>(readHash);
  const [toast, setToast] = useState<string | null>(null);
  const [deptName, setDeptName] = useState<string | null>(null);

  useEffect(() => {
    const onHash = () => setRoute(readHash());
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3500);
    return () => clearTimeout(t);
  }, [toast]);

  // ROUTE GUARD: wrong area for this role -> send to the role's own home
  const home = session ? (HOME[session.role as StaffRole] as Area) : null;
  useEffect(() => {
    if (home && route.area !== home) goto(home);
  }, [home, route.area]);

  useEffect(() => {
    if (session?.role === "admin") adminApi.me().then((m) => setDeptName(m.department?.name ?? null)).catch(() => {});
  }, [session]);

  if (!session) return <Login onDone={() => { const s = getSession(); setSession(s); if (s) goto(HOME[s.role]); }} />;
  if (route.area !== home) return null; // redirecting

  const area = route.area;
  const base = area;
  const back = (message?: string) => { if (message) setToast(message); goto(base); };

  let page;
  if (area === "officer") {
    page = route.view === "activity" ? <Activity />
      : route.view === "app" && route.id ? <Detail id={route.id} onBack={() => back()} onDecided={back} onAuthLost={() => { logout(); setSession(null); }} />
      : <Inbox onOpen={(id) => goto(`officer/app/${encodeURIComponent(id)}`)} />;
  } else if (area === "admin") {
    page = route.view === "officers" ? <Officers />
      : route.view === "activity" ? <Activity load={() => adminApi.activity()} />
      : <AdminDashboard />;
  } else {
    page = route.view === "departments" ? <Departments onOpen={(id) => goto(`superadmin/dept/${id}`)} />
      : route.view === "dept" && route.id ? <DepartmentDetail id={route.id} onBack={() => goto("superadmin/departments")} />
      : route.view === "activity" ? <Activity load={() => adminApi.activity()} />
      : <SuperOverview onOpen={(id) => goto(`superadmin/dept/${id}`)} />;
  }
  const current = route.view === "app" ? "" : route.view === "dept" ? "departments" : route.view;

  return (
    <div className="ofc">
      <header className="ofc-top">
        <button className="ofc-brand" onClick={() => goto(base)}>
          <Logo size={28} onDark /> Namma Ooru <span>· {TITLE[area]}</span>
        </button>
        <nav className="ofc-nav">
          {NAV[area].map((n) => (
            <button key={n.view} className={current === n.view ? "ofc-navbtn ofc-navbtn-on" : "ofc-navbtn"} onClick={() => goto(n.view ? `${base}/${n.view}` : base)}>{n.label}</button>
          ))}
        </nav>
        <div className="ofc-top-right">
          {USE_MOCK && <span className="ofc-chip ofc-chip-grey">Demo data</span>}
          <span className="ofc-muted">{deptName ? `${deptName} · ` : ""}{session.email}</span>
          <button className="ofc-btn ofc-btn-ghost" onClick={() => { logout(); setSession(null); }}>Log out</button>
        </div>
      </header>
      <main className="ofc-main">{page}</main>
      {toast && <div className="ofc-toast" role="status">{toast}</div>}
    </div>
  );
}
