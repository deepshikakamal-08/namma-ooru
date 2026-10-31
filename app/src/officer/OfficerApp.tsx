import { useEffect, useState } from "react";
import "./officer.css";
import { getSession, logout, USE_MOCK } from "./api";
import Login from "./Login";
import Inbox from "./Inbox";
import Detail from "./Detail";
import Activity from "./Activity";
import { Logo } from "../icons";
import { adminApi } from "../admin/api";
import { AdminDashboard, DepartmentDetail, Departments, Officers, SuperOverview } from "../admin/Views";
import type { StaffRole } from "./types";

// Two separate pages, never linked from the resident app or the landing page:
//   /staff       officers + department admins (same portal; the admin gets extra tabs)
//   /superadmin  Namma Ooru super admin only (password + authenticator code)
// Inside a page the URL hash picks the screen: #/applications, #/app/<id>, #/officers ...
// The backend checks the role again on every call, and the database a third time.
export type PortalKind = "staff" | "super";
type Route = { view: string; id?: string };

const ALLOWED: Record<PortalKind, StaffRole[]> = { staff: ["panchayat", "admin"], super: ["superadmin"] };
const NAV: Record<StaffRole, { view: string; label: string }[]> = {
  panchayat: [{ view: "", label: "Applications" }, { view: "activity", label: "Activity log" }],
  admin: [{ view: "", label: "Applications" }, { view: "dashboard", label: "Dashboard" }, { view: "officers", label: "Officers" }, { view: "activity", label: "Activity log" }],
  superadmin: [{ view: "", label: "Overview" }, { view: "departments", label: "Departments" }, { view: "activity", label: "Activity log" }],
};
const ROLE_TITLE: Record<StaffRole, string> = { panchayat: "Officer", admin: "Admin", superadmin: "Super admin" };

function readHash(): Route {
  const [view = "", id] = window.location.hash.replace(/^#\/?/, "").split("/");
  return { view, id: id && decodeURIComponent(id) };
}
const goto = (path: string) => { window.location.hash = "#/" + path; };

export default function Portal({ kind }: { kind: PortalKind }) {
  const allowed = ALLOWED[kind];
  const [session, setSession] = useState(() => {
    const s = getSession();
    if (s && !allowed.includes(s.role)) { logout(); return null; } // a session from the other page
    return s;
  });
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
  useEffect(() => {
    if (session && session.role !== "superadmin") adminApi.me().then((m) => setDeptName(m.department?.name ?? null)).catch(() => {});
  }, [session]);

  const signOut = () => { logout(); setSession(null); goto(""); };

  if (!session) {
    return kind === "super"
      ? <Login allowed={allowed} title="Super admin" subtitle="Namma Ooru team · password + authenticator code" onDone={() => { setSession(getSession()); goto(""); }} />
      : <Login allowed={allowed} title="Staff portal" subtitle="Namma Ooru · officers and department admins" onDone={() => { setSession(getSession()); goto(""); }} />;
  }

  const role = session.role;
  const nav = NAV[role];
  // ROUTE GUARD inside the page: a tab this role doesn't have -> back to the first tab
  const known = new Set([...nav.map((n) => n.view), "app", "dept"]);
  const view = known.has(route.view) && !(route.view === "dept" && role !== "superadmin") ? route.view : "";
  const back = (message?: string) => { if (message) setToast(message); goto(""); };

  let page;
  if (role === "superadmin") {
    page = view === "departments" ? <Departments onOpen={(id) => goto(`dept/${id}`)} />
      : view === "dept" && route.id ? <DepartmentDetail id={route.id} onBack={() => goto("departments")} />
      : view === "activity" ? <Activity load={() => adminApi.activity()} />
      : <SuperOverview onOpen={(id) => goto(`dept/${id}`)} />;
  } else {
    page = view === "app" && route.id ? <Detail id={route.id} onBack={() => back()} onDecided={back} onAuthLost={signOut} />
      : view === "dashboard" && role === "admin" ? <AdminDashboard />
      : view === "officers" && role === "admin" ? <Officers />
      : view === "activity" ? <Activity load={role === "admin" ? () => adminApi.activity() : undefined} />
      : <Inbox onOpen={(id) => goto(`app/${encodeURIComponent(id)}`)} />;
  }
  const current = view === "app" ? "" : view === "dept" ? "departments" : view;

  return (
    <div className={`ofc ${role === "superadmin" ? "ofc-super" : ""}`}>
      <header className="ofc-top">
        <button className="ofc-brand" onClick={() => goto("")}>
          <Logo size={28} onDark /> Namma Ooru <span>· {ROLE_TITLE[role]}</span>
        </button>
        <nav className="ofc-nav">
          {nav.map((n) => (
            <button key={n.view} className={current === n.view ? "ofc-navbtn ofc-navbtn-on" : "ofc-navbtn"} onClick={() => goto(n.view)}>{n.label}</button>
          ))}
        </nav>
        <div className="ofc-top-right">
          {USE_MOCK && <span className="ofc-chip ofc-chip-grey">Demo data</span>}
          <span className="ofc-muted">{deptName ? `${deptName} · ` : ""}{session.email}</span>
          <button className="ofc-btn ofc-btn-ghost" onClick={signOut}>Log out</button>
        </div>
      </header>
      <main className="ofc-main">{page}</main>
      {toast && <div className="ofc-toast" role="status">{toast}</div>}
    </div>
  );
}
