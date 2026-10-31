import { useEffect, useState } from "react";
import { api, type Application } from "../api";
import { speak } from "../lib/audio";
import { go, useApp } from "../store";
import { Btn, ErrorBox, Screen, Spinner } from "../ui";
import { Icon } from "../icons";

export function Submit({ appId }: { appId: string }) {
  const { t, lang } = useApp();
  const [agree, setAgree] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  useEffect(() => { speak(t("declText"), lang); }, [lang]); // eslint-disable-line react-hooks/exhaustive-deps

  async function send() {
    setBusy(true); setError(null);
    try { await api.submit(appId); go(`done/${appId}`); } catch (e) { setError(e); } finally { setBusy(false); }
  }
  return (
    <Screen title={t("declaration")} back={() => go(`check/${appId}`)}
      footer={<Btn big disabled={!agree || busy} onClick={send}>{busy ? t("loading") : t("submit")}</Btn>}>
      <div className="card">
        <p className="decl">{t("declText")}</p>
        <button className="link" onClick={() => speak(t("declText"), lang)}>{t("readAloud")}</button>
        <label className="agree"><input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} /> {t("agree")}</label>
      </div>
      <ErrorBox error={error} />
    </Screen>
  );
}

export function Done({ appId }: { appId: string }) {
  const { t, lang } = useApp();
  const [app, setApp] = useState<Application | null>(null);
  const [error, setError] = useState<unknown>(null);
  useEffect(() => { api.get(appId).then((a) => {
    setApp(a);
    speak(`${a.status === "pack_ready" ? t("packReady") : t("submitted")}. ${t("refNo")}: ${(a.ref_no ?? "").split("").join(" ")}`, lang);
  }).catch(setError); }, [appId]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!app) return <Screen title={t("submitted")}>{error ? <ErrorBox error={error} /> : <Spinner />}</Screen>;
  return (
    <Screen title={t("submitted")} footer={<Btn big onClick={() => go("home")}>{t("home")}</Btn>}>
      <div className="done">
        <div className="done-icon"><Icon name="check" size={52} /></div>
        <p className="muted">{t("refNo")}</p>
        <div className="ref">{app.ref_no}</div>
        <p>{app.status === "pack_ready" ? t("packReady") : t("keepRef")}</p>
        <button className="link" onClick={() => speak(`${t("refNo")}: ${(app.ref_no ?? "").split("").join(" ")}`, lang)}>{t("readAloud")}</button>
      </div>
    </Screen>
  );
}
