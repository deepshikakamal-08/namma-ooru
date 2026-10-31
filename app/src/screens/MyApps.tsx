import { useEffect, useState } from "react";
import { api, type MyApp } from "../api";
import { speak } from "../lib/audio";
import { go, useApp } from "../store";
import { Badge, Btn, ErrorBox, Screen, Spinner } from "../ui";
import { Icon } from "../icons";

export default function MyApps() {
  const { t, lang } = useApp();
  const [list, setList] = useState<MyApp[] | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = () => { setError(null); api.myApps().then(setList).catch(setError); };
  useEffect(load, []);

  async function act(id: string, fn: () => Promise<unknown>, then?: string) {
    setBusy(id); setError(null);
    try { await fn(); if (then) go(then); else load(); } catch (e) { setError(e); } finally { setBusy(null); }
  }
  const sayStatus = (a: MyApp) => speak(
    `${a.service}. ${t(`st_${a.status}` as any)}. ${a.status === "returned" && a.reason ? `${t("reasonLabel")}: ${a.reason[lang]}` : a.status === "approved" ? t("approvedMsg") : ""}`, lang);

  return (
    <Screen title={t("myApplications")} back={() => go("home")}>
      <ErrorBox error={error} onRetry={load} />
      {!list && !error && <Spinner text={t("loading")} />}
      {list && list.length === 0 && <p className="muted center">{t("none")}</p>}
      {list?.map((a) => (
        <div key={a.id} className={`app-card app-${a.status}`}>
          <div className="row-item">
            <div><b>{a.service}</b><div className="mono small">{a.ref_no ?? "—"}</div></div>
            <Badge v={a.status} />
          </div>
          {a.status === "returned" && a.reason && (
            <div className="returned"><b>{t("reasonLabel")}:</b> {a.reason[lang]}{a.officer_note ? <div className="muted small">“{a.officer_note}”</div> : null}</div>
          )}
          <div className="two">
            <Btn kind="ghost" onClick={() => sayStatus(a)}><Icon name="speaker" /></Btn>
            {a.status === "draft" && <Btn onClick={() => go(`q/${a.id}/0`)}>{t("continueDraft")}</Btn>}
            {a.status === "draft" && <Btn kind="danger" disabled={busy === a.id} onClick={() => act(a.id, () => api.remove(a.id))}>{t("deleteDraft")}</Btn>}
            {a.status === "returned" && <Btn disabled={busy === a.id} onClick={() => act(a.id, () => api.reopen(a.id), `q/${a.id}/0`)}>{t("reopen")}</Btn>}
          </div>
        </div>
      ))}
    </Screen>
  );
}
