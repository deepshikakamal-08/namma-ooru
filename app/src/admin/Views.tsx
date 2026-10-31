import { useEffect, useState, type FormEvent } from "react";
import Activity from "../officer/Activity";
import { adminApi, type Counts, type Dashboard as Dash, type Department, type Overview as Ov, type Staff } from "./api";

// ---------- small shared pieces ----------
function useLoad<T>(fn: () => Promise<T>, deps: unknown[] = []) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const reload = () => { setError(null); fn().then(setData).catch((e) => setError(e.message)); };
  useEffect(reload, deps); // eslint-disable-line react-hooks/exhaustive-deps
  return { data, error, reload };
}

function Stats({ c, extra }: { c: Counts; extra?: { label: string; value: number }[] }) {
  const items = [
    ...(extra ?? []),
    { label: "Received", value: c.received },
    { label: "Pending", value: c.pending },
    { label: "Approved", value: c.approved },
    { label: "Returned", value: c.returned },
  ];
  return (
    <div className="ofc-stats">
      {items.map((i) => (
        <div key={i.label} className="ofc-card ofc-stat"><div className="ofc-stat-n">{i.value}</div><div className="ofc-muted">{i.label}</div></div>
      ))}
    </div>
  );
}

const StatusChip = ({ active }: { active: boolean }) => (
  <span className={`ofc-chip ${active ? "ofc-chip-green" : "ofc-chip-red"}`}>{active ? "Active" : "Disabled"}</span>
);

function newPassword() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";
  const pick = () => chars[crypto.getRandomValues(new Uint32Array(1))[0] % chars.length];
  return Array.from({ length: 12 }, pick).join("") + "#" + (10 + (crypto.getRandomValues(new Uint8Array(1))[0] % 89));
}

/** Create a login (admin or officer). Shows the password once so it can be handed over privately. */
function CreateLogin({ title, onCreate }: { title: string; onCreate: (email: string, password: string, name: string) => Promise<unknown> }) {
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [password, setPassword] = useState(newPassword);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{ email: string; password: string } | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true); setError(null); setDone(null);
    try {
      await onCreate(email.trim(), password, name.trim());
      setDone({ email: email.trim(), password });
      setEmail(""); setName(""); setPassword(newPassword());
    } catch (err) { setError(err instanceof Error ? err.message : "Could not create"); } finally { setBusy(false); }
  }

  return (
    <form className="ofc-card ofc-form" onSubmit={submit}>
      <h2>{title}</h2>
      <div className="ofc-form-grid">
        <label className="ofc-label">Email<input className="ofc-input" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} /></label>
        <label className="ofc-label">Name (optional)<input className="ofc-input" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} /></label>
        <label className="ofc-label">First password (min 10)
          <div className="ofc-row"><input className="ofc-input ofc-mono" required minLength={10} value={password} onChange={(e) => setPassword(e.target.value)} style={{ flex: 1 }} />
            <button type="button" className="ofc-btn ofc-btn-ghost" onClick={() => setPassword(newPassword())}>New</button></div>
        </label>
      </div>
      {error && <p className="ofc-error">{error}</p>}
      {done && (
        <p className="ofc-ok">Created <b>{done.email}</b>. First password: <span className="ofc-mono"><b>{done.password}</b></span>. Share it privately (not in a group); it is not shown again.</p>
      )}
      <div><button className="ofc-btn ofc-btn-primary" disabled={busy}>{busy ? "Creating…" : "Create login"}</button></div>
    </form>
  );
}

function StaffTable({ rows, onToggle, showWork }: { rows: Staff[]; onToggle: (s: Staff) => void; showWork?: boolean }) {
  const [note, setNote] = useState<string | null>(null);
  async function resetMfa(s: Staff) {
    if (!window.confirm(`Reset two-step verification for ${s.display_name}? They will set up their authenticator again at next sign-in.`)) return;
    try { await adminApi.resetMfa(s.id); setNote(`Two-step verification reset for ${s.display_name}.`); }
    catch (e) { setNote(e instanceof Error ? e.message : "Failed"); }
  }
  if (!rows.length) return <div className="ofc-card ofc-empty">No logins yet</div>;
  return (
    <div className="ofc-card ofc-table-wrap">
      <table className="ofc-table ofc-log">
        <thead><tr><th>Name / email</th><th>Status</th>{showWork && <th>Approved</th>}{showWork && <th>Returned</th>}<th></th></tr></thead>
        <tbody>
          {rows.map((s) => (
            <tr key={s.id}>
              <td><b>{s.display_name}</b><div className="ofc-muted ofc-small">{s.role === "admin" ? "Admin" : "Officer"}</div></td>
              <td><StatusChip active={s.active} /></td>
              {showWork && <td>{s.approved ?? 0}</td>}
              {showWork && <td>{s.returned ?? 0}</td>}
              <td style={{ textAlign: "right", whiteSpace: "nowrap" }}>
                <button className="ofc-btn ofc-btn-ghost" onClick={() => resetMfa(s)} title="Lost phone? Remove their authenticator">Reset 2-step</button>{" "}
                <button className={`ofc-btn ${s.active ? "ofc-btn-ghost" : "ofc-btn-primary"}`} onClick={() => onToggle(s)}>{s.active ? "Disable" : "Enable"}</button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {note && <p className="ofc-ok" style={{ margin: "0.6rem 1rem" }}>{note}</p>}
    </div>
  );
}

// ---------- ADMIN (department head) ----------
export function AdminDashboard({ dept }: { dept?: string }) {
  const { data, error } = useLoad<Dash>(() => adminApi.dashboard(dept), [dept]);
  if (error) return <p className="ofc-error">{error}</p>;
  if (!data) return <p className="ofc-muted">Loading…</p>;
  return (
    <section>
      <div className="ofc-row ofc-between"><h1>{data.department}</h1><span className="ofc-muted">Department dashboard</span></div>
      <Stats c={data} />
      <h2 className="ofc-h2">By service</h2>
      {data.by_service.length === 0 ? <div className="ofc-card ofc-empty">No applications yet</div> : (
        <div className="ofc-card ofc-table-wrap">
          <table className="ofc-table ofc-log">
            <thead><tr><th>Service</th><th>Received</th><th>Pending</th><th>Approved</th><th>Returned</th></tr></thead>
            <tbody>{data.by_service.map((s) => (
              <tr key={s.service}><td><b>{s.service}</b></td><td>{s.received}</td><td>{s.pending}</td><td>{s.approved}</td><td>{s.returned}</td></tr>
            ))}</tbody>
          </table>
        </div>
      )}
    </section>
  );
}

export function Officers({ dept }: { dept?: string }) {
  const { data, error, reload } = useLoad<Staff[]>(() => adminApi.officers(dept), [dept]);
  const [msg, setMsg] = useState<string | null>(null);
  async function toggle(s: Staff) {
    setMsg(null);
    try { await adminApi.setStaffActive(s.id, !s.active); reload(); } catch (e) { setMsg(e instanceof Error ? e.message : "Failed"); }
  }
  return (
    <section>
      <div className="ofc-row ofc-between"><h1>Officers</h1><span className="ofc-muted">Logins for this department</span></div>
      <CreateLogin title="Create officer login" onCreate={async (email, password, name) => { await adminApi.createOfficer({ email, password, display_name: name || undefined }, dept); reload(); }} />
      {(error || msg) && <p className="ofc-error">{error || msg}</p>}
      {data ? <StaffTable rows={data} onToggle={toggle} showWork /> : !error && <p className="ofc-muted">Loading…</p>}
    </section>
  );
}

// ---------- SUPER ADMIN ----------
export function SuperOverview({ onOpen }: { onOpen: (id: string) => void }) {
  const { data, error } = useLoad<Ov>(() => adminApi.overview());
  if (error) return <p className="ofc-error">{error}</p>;
  if (!data) return <p className="ofc-muted">Loading…</p>;
  return (
    <section>
      <div className="ofc-row ofc-between"><h1>All departments</h1><span className="ofc-muted">Namma Ooru super admin</span></div>
      <Stats c={data} extra={[{ label: "Departments", value: data.departments }, { label: "Officers", value: data.officers }]} />
      <h2 className="ofc-h2">Departments</h2>
      <DeptTable rows={data.by_department} onOpen={onOpen} />
    </section>
  );
}

function DeptTable({ rows, onOpen, onToggle }: { rows: Department[]; onOpen: (id: string) => void; onToggle?: (d: Department) => void }) {
  if (!rows.length) return <div className="ofc-card ofc-empty">No departments yet</div>;
  return (
    <div className="ofc-card ofc-table-wrap">
      <table className="ofc-table">
        <thead><tr><th>Department</th><th>Admins</th><th>Officers</th><th>Received</th><th>Pending</th><th>Approved</th><th>Returned</th><th>Status</th>{onToggle && <th></th>}</tr></thead>
        <tbody>{rows.map((d) => (
          <tr key={d.id} onClick={() => onOpen(d.id)}>
            <td><b>{d.name}</b><div className="ofc-muted ofc-small">{d.district ?? ""}</div></td>
            <td>{d.admins}</td><td>{d.officers}</td><td>{d.received}</td><td>{d.pending}</td><td>{d.approved}</td><td>{d.returned}</td>
            <td><StatusChip active={d.active} /></td>
            {onToggle && <td style={{ textAlign: "right" }}><button className="ofc-btn ofc-btn-ghost" onClick={(e) => { e.stopPropagation(); onToggle(d); }}>{d.active ? "Suspend" : "Activate"}</button></td>}
          </tr>
        ))}</tbody>
      </table>
    </div>
  );
}

export function Departments({ onOpen }: { onOpen: (id: string) => void }) {
  const { data, error, reload } = useLoad<Department[]>(() => adminApi.departments());
  const [name, setName] = useState("");
  const [district, setDistrict] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  async function create(e: FormEvent) {
    e.preventDefault(); setBusy(true); setMsg(null);
    try { await adminApi.createDepartment(name.trim(), district.trim()); setName(""); setDistrict(""); reload(); }
    catch (err) { setMsg(err instanceof Error ? err.message : "Failed"); } finally { setBusy(false); }
  }
  async function toggle(d: Department) {
    try { await adminApi.setDepartmentActive(d.id, !d.active); reload(); } catch (err) { setMsg(err instanceof Error ? err.message : "Failed"); }
  }
  return (
    <section>
      <div className="ofc-row ofc-between"><h1>Departments</h1><span className="ofc-muted">One per local body</span></div>
      <form className="ofc-card ofc-form" onSubmit={create}>
        <h2>Add a department</h2>
        <div className="ofc-form-grid">
          <label className="ofc-label">Name<input className="ofc-input" required minLength={2} maxLength={80} value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Kulithalai Municipality" /></label>
          <label className="ofc-label">District<input className="ofc-input" maxLength={60} value={district} onChange={(e) => setDistrict(e.target.value)} placeholder="e.g. Karur" /></label>
        </div>
        <div><button className="ofc-btn ofc-btn-primary" disabled={busy}>{busy ? "Adding…" : "Add department"}</button></div>
      </form>
      {(error || msg) && <p className="ofc-error">{error || msg}</p>}
      {data ? <DeptTable rows={data} onOpen={onOpen} onToggle={toggle} /> : !error && <p className="ofc-muted">Loading…</p>}
    </section>
  );
}

export function DepartmentDetail({ id, onBack }: { id: string; onBack: () => void }) {
  const admins = useLoad<Staff[]>(() => adminApi.admins(id), [id]);
  const [msg, setMsg] = useState<string | null>(null);
  async function toggle(s: Staff) {
    try { await adminApi.setStaffActive(s.id, !s.active); admins.reload(); } catch (e) { setMsg(e instanceof Error ? e.message : "Failed"); }
  }
  return (
    <section>
      <button className="ofc-btn ofc-btn-ghost" onClick={onBack}>‹ Departments</button>
      <AdminDashboard dept={id} />
      <h2 className="ofc-h2">Admins</h2>
      <CreateLogin title="Create admin login for this department" onCreate={async (email, password, name) => { await adminApi.createAdmin(id, { email, password, display_name: name || undefined }); admins.reload(); }} />
      {(admins.error || msg) && <p className="ofc-error">{admins.error || msg}</p>}
      {admins.data && <StaffTable rows={admins.data} onToggle={toggle} />}
      <Officers dept={id} />
      <h2 className="ofc-h2">Activity in this department</h2>
      <Activity load={() => adminApi.activity(id)} />
    </section>
  );
}

export { Activity };
