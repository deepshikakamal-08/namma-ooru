import { useEffect, useState } from "react";
import { getActivity, timeAgo } from "./api";
import type { ActivityItem } from "./types";

// What each logged action means, in plain words, and how it is coloured.
const ACTION: Record<string, { text: string; tone: string }> = {
  officer_login: { text: "Officer signed in", tone: "grey" },
  staff_login: { text: "Staff signed in", tone: "grey" },
  department_created: { text: "Department created", tone: "green" },
  department_updated: { text: "Department renamed", tone: "grey" },
  department_suspended: { text: "Department suspended", tone: "red" },
  department_activated: { text: "Department activated", tone: "green" },
  admin_created: { text: "Admin login created", tone: "green" },
  officer_created: { text: "Officer login created", tone: "green" },
  user_disabled: { text: "Login disabled", tone: "red" },
  user_enabled: { text: "Login enabled", tone: "green" },
  mfa_reset: { text: "Two-step verification reset", tone: "amber" },
  member_added: { text: "New family member added", tone: "grey" },
  member_login: { text: "Resident opened the app (PIN)", tone: "grey" },
  pin_wrong: { text: "Wrong PIN entered", tone: "amber" },
  pin_locked: { text: "Locked after 5 wrong PINs", tone: "red" },
  created: { text: "Application started", tone: "grey" },
  submitted: { text: "Application submitted", tone: "green" },
  pack_ready: { text: "Document pack ready", tone: "green" },
  reopened: { text: "Reopened to fix", tone: "amber" },
  viewed: { text: "Officer viewed", tone: "grey" },
  approved: { text: "Approved", tone: "green" },
  returned: { text: "Returned to resident", tone: "red" },
  photo_deleted: { text: "Photos deleted after decision", tone: "grey" },
  photo_delete_failed: { text: "Photo deletion failed", tone: "red" },
  duplicate_flagged: { text: "Duplicate photo flagged", tone: "amber" },
};

const FILTERS: { key: string; label: string; match: (a: ActivityItem) => boolean }[] = [
  { key: "all", label: "All", match: () => true },
  { key: "logins", label: "Sign-ins", match: (a) => ["officer_login", "staff_login", "member_login", "member_added", "pin_wrong", "pin_locked"].includes(a.action) },
  { key: "apps", label: "Applications", match: (a) => !!a.ref_no },
  { key: "staff", label: "Staff", match: (a) => a.role !== "Resident" },
];

export default function Activity({ load: loader = getActivity }: { load?: () => Promise<ActivityItem[]> }) {
  const [items, setItems] = useState<ActivityItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState("all");

  const load = () => {
    setError(null);
    loader().then(setItems).catch((e) => setError(e.message));
  };
  useEffect(load, []); // eslint-disable-line react-hooks/exhaustive-deps

  const f = FILTERS.find((x) => x.key === filter) ?? FILTERS[0];
  const shown = (items ?? []).filter(f.match);

  return (
    <section>
      <div className="ofc-row ofc-between">
        <h1>Activity log</h1>
        <button className="ofc-btn ofc-btn-ghost" onClick={load}>Refresh</button>
      </div>
      <p className="ofc-muted">Who signed in and what they did, newest first. Residents are shown by the last 4 digits of their phone.</p>

      <div className="ofc-tabs" role="tablist">
        {FILTERS.map((x) => (
          <button key={x.key} role="tab" aria-selected={filter === x.key} className={filter === x.key ? "ofc-tab ofc-tab-on" : "ofc-tab"} onClick={() => setFilter(x.key)}>
            {x.label}
          </button>
        ))}
      </div>

      {error && <p className="ofc-error">{error}</p>}
      {!items && !error && <p className="ofc-muted">Loading…</p>}
      {items && shown.length === 0 && <div className="ofc-card ofc-empty">Nothing here yet</div>}

      {shown.length > 0 && (
        <div className="ofc-card ofc-table-wrap">
          <table className="ofc-table ofc-log">
            <thead>
              <tr>
                <th>When</th>
                <th>Who</th>
                <th>What happened</th>
                <th>Application</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((a) => {
                const act = ACTION[a.action] ?? { text: a.action.replace(/_/g, " "), tone: "grey" };
                return (
                  <tr key={a.id}>
                    <td title={new Date(a.at).toLocaleString()}>
                      {timeAgo(a.at)}
                      <div className="ofc-muted ofc-small">{new Date(a.at).toLocaleString()}</div>
                    </td>
                    <td>
                      <b>{a.role === "Resident" ? a.member ?? a.who : a.who}</b>
                      <div className="ofc-muted ofc-small">
                        {a.role}{a.role === "Resident" ? (a.member ? ` · ${a.who}` : "") : a.member ? ` · applicant ${a.member}` : ""}
                      </div>
                    </td>
                    <td><span className={`ofc-chip ofc-chip-${act.tone}`}>{act.text}</span>{a.target && <div className="ofc-muted ofc-small">{a.target}</div>}</td>
                    <td>{a.ref_no ? <><b>{a.ref_no}</b><div className="ofc-muted ofc-small">{a.service}</div></> : <span className="ofc-muted">—</span>}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
