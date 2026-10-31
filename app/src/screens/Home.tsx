import { useEffect, useState } from "react";
import { api, type MyApp, type Service } from "../api";
import { speak } from "../lib/audio";
import { go, useApp } from "../store";
import { Badge, Btn, ErrorBox, Screen, Spinner } from "../ui";
import { services } from "./data";
import { Icon, SERVICE_ICON } from "../icons";

export default function Home() {
  const { t, lang, member, signOutMember } = useApp();
  const [list, setList] = useState<Service[] | null>(null);
  const [mine, setMine] = useState<MyApp[] | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = () => {
    setError(null);
    services(lang).then(setList).catch(setError);
    api.myApps().then(setMine).catch(setError);
  };
  useEffect(load, [lang]);

  async function start(s: Service) {
    setBusy(s.id); setError(null);
    try {
      const a = await api.create(s.id);
      go(`q/${a.id}/0`);
    } catch (e) { setError(e); } finally { setBusy(null); }
  }

  const open = mine?.filter((a) => a.status === "draft" || a.status === "returned") ?? [];
  return (
    <Screen title={`${t("hello")}, ${member?.name ?? ""}`}>
      <ErrorBox error={error} onRetry={load} />
      {open.length > 0 && (
        <section className="card">
          {open.slice(0, 3).map((a) => (
            <div key={a.id} className="row-item">
              <div><b>{a.service}</b><div className="muted small">{a.ref_no ?? ""}</div></div>
              <Badge v={a.status} />
              <Btn kind="ghost" onClick={() => go(a.status === "returned" ? "my" : `q/${a.id}/0`)}>{t("continueDraft")}</Btn>
            </div>
          ))}
        </section>
      )}
      <div className="section-head">
        <h2>{t("whichService")}</h2>
        <button className="icon-btn" aria-label={t("readAloud")} onClick={() => speak(t("whichService") + ". " + (list ?? []).map((s) => s.name).join(", "), lang)}><Icon name="speaker" /></button>
      </div>
      {!list && !error && <Spinner text={t("loading")} />}
      <div className="service-grid">
        {list?.map((s) => (
          <button key={s.id} className="service" onClick={() => start(s)} disabled={!!busy}>
            <span className="service-icon"><Icon name={SERVICE_ICON[s.id] ?? "doc"} size={26} /></span>
            <span className="service-text">
              <span className="service-name">{s.name}</span>
              {s.handled_by === "esevai_pack" && <span className="muted small">{t("esevai")}</span>}
            </span>
            {busy === s.id ? <span className="spinner small" /> : <Icon name="chevron" size={20} className="ico chev" />}
          </button>
        ))}
      </div>
      <div className="home-actions">
        <Btn kind="ghost" big onClick={() => go("my")}><Icon name="list" /> {t("myApplications")}</Btn>
        <button className="link" onClick={() => { signOutMember(); go("members"); }}>{t("switchMember")}</button>
      </div>
    </Screen>
  );
}
