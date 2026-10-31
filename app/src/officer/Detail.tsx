import { useCallback, useEffect, useState } from "react";
import { decide, getApplication, getReturnReasons, maskAadhaar, mockSimulateOtherOfficer, timeAgo, USE_MOCK } from "./api";
import { ApiError, type ApplicationDetail, type ReturnReason } from "./types";
import { label, ResultBadge, StatusBadge } from "./ui";

interface Props {
  id: string;
  onBack: () => void;
  onDecided: (message: string) => void;
  onAuthLost: () => void;
}

type Panel = null | "approve" | "return";

export default function Detail({ id, onBack, onDecided, onAuthLost }: Props) {
  const [app, setApp] = useState<ApplicationDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reasons, setReasons] = useState<ReturnReason[]>([]);
  const [panel, setPanel] = useState<Panel>(null);
  const [reason, setReason] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [zoom, setZoom] = useState<string | null>(null);

  const load = useCallback(() => {
    setError(null);
    getApplication(id)
      .then(setApp)
      .catch((e: ApiError) => {
        if (e.status === 401) onAuthLost();
        setError(e.message);
      });
  }, [id, onAuthLost]);

  useEffect(() => {
    load();
    getReturnReasons().then(setReasons).catch(() => setReasons([]));
  }, [load]);

  async function confirm() {
    if (!app || !panel) return;
    if (panel === "return" && !reason) {
      setActionError("Choose a reason");
      return;
    }
    setBusy(true);
    setActionError(null);
    try {
      const r = await decide(app.id, panel, panel === "return" ? reason : undefined, note.trim() || undefined);
      onDecided(r.status === "approved" ? `${app.ref_no} approved` : `${app.ref_no} returned. The resident will hear the reason in Tamil`);
    } catch (e) {
      const err = e as ApiError;
      if (err.code === "INVALID_STATE") {
        setActionError("Already decided by another officer");
        setPanel(null);
        load();
      } else {
        if (err.status === 401) onAuthLost();
        setActionError(err.message);
      }
    } finally {
      setBusy(false);
    }
  }

  if (error)
    return (
      <section>
        <button className="ofc-btn ofc-btn-ghost" onClick={onBack}>← Inbox</button>
        <p className="ofc-error">{error}</p>
      </section>
    );
  if (!app) return <p className="ofc-muted">Loading…</p>;

  const decided = app.status !== "submitted";
  const aadhaarDoc = app.documents.find((d) => d.doc_type === "aadhaar");

  return (
    <section className="ofc-detail">
      <button className="ofc-btn ofc-btn-ghost" onClick={onBack}>← Inbox</button>

      <div className="ofc-card ofc-head">
        <div>
          <div className="ofc-mono ofc-ref">{app.ref_no}</div>
          <h1>{app.service}</h1>
          <p className="ofc-muted">
            {app.applicant} · submitted {timeAgo(app.submitted_at)}
            {aadhaarDoc && <> · Aadhaar <span className="ofc-mono">{maskAadhaar(aadhaarDoc.extracted?.aadhaar_last4)}</span></>}
          </p>
        </div>
        <StatusBadge status={app.status} />
      </div>

      <div className="ofc-grid">
        <div className="ofc-col">
          {/* Check result */}
          <div className="ofc-card">
            <h2>Check result</h2>
            {(app.check_result?.items ?? []).map((it) => (
              <div key={it.field} className="ofc-check">
                <div className="ofc-row ofc-between">
                  <strong>{label(it.field)}</strong>
                  <div className="ofc-row">
                    {typeof it.score === "number" && <span className="ofc-muted ofc-mono">score {it.score.toFixed(2)}</span>}
                    <ResultBadge result={it.result} />
                  </div>
                </div>
                <ul className="ofc-values">
                  {it.values.map((v, i) => (
                    <li key={i}>
                      <span className="ofc-muted">{label(v.source)}</span>
                      <span>{String(v.value)}</span>
                    </li>
                  ))}
                </ul>
                {it.reason?.en && <p className="ofc-reason">{it.reason.en}</p>}
              </div>
            ))}
            {!app.check_result && <p className="ofc-muted">No check result</p>}
            <p className="ofc-muted ofc-small">Flag only. The officer decides.</p>
          </div>

          {/* Answers */}
          <div className="ofc-card">
            <h2>Answers</h2>
            <ul className="ofc-values">
              {Object.entries(app.answers).map(([k, a]) => (
                <li key={k}>
                  <span className="ofc-muted">{label(k)}</span>
                  <span>
                    {String(a.value)} <span className="ofc-chip ofc-chip-grey">{a.source}</span>
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </div>

        <div className="ofc-col">
          {/* Documents */}
          <div className="ofc-card">
            <h2>Documents</h2>
            {decided ? (
              <p className="ofc-muted">Photos deleted after decision.</p>
            ) : (
              <div className="ofc-docs">
                {app.documents.map((d, i) => (
                  <figure key={i}>
                    {d.signed_url ? (
                      <button className="ofc-thumb" onClick={() => setZoom(d.signed_url)}>
                        <img src={d.signed_url} alt={label(d.doc_type)} />
                      </button>
                    ) : (
                      <div className="ofc-thumb ofc-muted">No photo</div>
                    )}
                    <figcaption>
                      <strong>{label(d.doc_type)}</strong>
                      {d.extracted?.name && <div>Name: {d.extracted.name}</div>}
                      {d.doc_type === "aadhaar" && <div className="ofc-mono">{maskAadhaar(d.extracted?.aadhaar_last4)}</div>}
                    </figcaption>
                  </figure>
                ))}
              </div>
            )}
          </div>

          {/* History */}
          <div className="ofc-card">
            <h2>History</h2>
            <ul className="ofc-history">
              {app.history.map((h, i) => (
                <li key={i}>
                  <span>{h.event.replace(/_/g, " ")}</span>
                  <span className="ofc-muted">{new Date(h.at).toLocaleString()}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>

      {/* Decision */}
      {actionError && <p className="ofc-error">{actionError}</p>}
      {!decided && (
        <div className="ofc-card ofc-decide">
          {panel === null && (
            <div className="ofc-row">
              <button className="ofc-btn ofc-btn-approve ofc-btn-big" onClick={() => setPanel("approve")}>Approve</button>
              <button className="ofc-btn ofc-btn-return ofc-btn-big" onClick={() => setPanel("return")}>Return</button>
              {USE_MOCK && (
                <button className="ofc-btn ofc-btn-ghost ofc-small" title="Demo: shows what happens when two officers decide the same application" onClick={() => mockSimulateOtherOfficer(app.id)}>
                  Demo: another officer decides first
                </button>
              )}
            </div>
          )}

          {panel === "approve" && (
            <div>
              <h2>Approve this application?</h2>
              <p className="ofc-muted">The resident will hear "approved" in Tamil. Photos are then deleted.</p>
              <div className="ofc-row">
                <button className="ofc-btn ofc-btn-approve ofc-btn-big" disabled={busy} onClick={confirm}>{busy ? "Saving…" : "Confirm approve"}</button>
                <button className="ofc-btn ofc-btn-ghost" onClick={() => setPanel(null)}>Cancel</button>
              </div>
            </div>
          )}

          {panel === "return" && (
            <div>
              <h2>Return with a reason</h2>
              <div className="ofc-reasons">
                {reasons.map((r) => (
                  <label key={r.code} className={reason === r.code ? "ofc-radio ofc-radio-on" : "ofc-radio"}>
                    <input type="radio" name="reason" value={r.code} checked={reason === r.code} onChange={() => setReason(r.code)} />
                    <span>{r.text.en}</span>
                    <span className="ofc-muted">{r.text.ta}</span>
                  </label>
                ))}
              </div>
              <label className="ofc-label">
                Note (optional)
                <textarea className="ofc-input" maxLength={200} rows={2} value={note} onChange={(e) => setNote(e.target.value)} />
              </label>
              <div className="ofc-row">
                <button className="ofc-btn ofc-btn-return ofc-btn-big" disabled={busy} onClick={confirm}>{busy ? "Saving…" : "Confirm return"}</button>
                <button className="ofc-btn ofc-btn-ghost" onClick={() => setPanel(null)}>Cancel</button>
              </div>
            </div>
          )}
        </div>
      )}

      {zoom && (
        <div className="ofc-zoom" onClick={() => setZoom(null)}>
          <img src={zoom} alt="Document" />
        </div>
      )}
    </section>
  );
}
