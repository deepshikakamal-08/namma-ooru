import { useEffect, useState } from "react";
import { getInbox, timeAgo } from "./api";
import type { InboxItem, Status } from "./types";
import { FlagChip } from "./ui";

const TABS: { status: Status; label: string }[] = [
  { status: "submitted", label: "Submitted" },
  { status: "approved", label: "Approved" },
  { status: "returned", label: "Returned" },
];

export default function Inbox({ onOpen }: { onOpen: (id: string) => void }) {
  const [tab, setTab] = useState<Status>("submitted");
  const [items, setItems] = useState<InboxItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    setItems(null);
    setError(null);
    getInbox(tab)
      .then((r) => alive && setItems(r))
      .catch((e) => alive && setError(e.message));
    return () => {
      alive = false;
    };
  }, [tab]);

  return (
    <section>
      <div className="ofc-row ofc-between">
        <h1>Applications to review</h1>
        <span className="ofc-muted">Oldest first</span>
      </div>

      <div className="ofc-tabs" role="tablist">
        {TABS.map((t) => (
          <button key={t.status} role="tab" aria-selected={tab === t.status} className={tab === t.status ? "ofc-tab ofc-tab-on" : "ofc-tab"} onClick={() => setTab(t.status)}>
            {t.label}
          </button>
        ))}
      </div>

      {error && <p className="ofc-error">{error}</p>}
      {!items && !error && <p className="ofc-muted">Loading…</p>}
      {items && items.length === 0 && <div className="ofc-card ofc-empty">No applications here</div>}

      {items && items.length > 0 && (
        <div className="ofc-card ofc-table-wrap">
          <table className="ofc-table">
            <thead>
              <tr>
                <th>Reference no</th>
                <th>Service</th>
                <th>Applicant</th>
                <th>Submitted</th>
                <th>Flags</th>
              </tr>
            </thead>
            <tbody>
              {items.map((it) => (
                <tr key={it.id} onClick={() => onOpen(it.id)} tabIndex={0} onKeyDown={(e) => e.key === "Enter" && onOpen(it.id)}>
                  <td className="ofc-mono">{it.ref_no}</td>
                  <td>{it.service}</td>
                  <td>{it.applicant}</td>
                  <td className="ofc-muted">{timeAgo(it.submitted_at)}</td>
                  <td>
                    <div className="ofc-chips">
                      {it.flags.length === 0 ? <FlagChip flag="none" /> : it.flags.map((f) => <FlagChip key={f} flag={f} />)}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
