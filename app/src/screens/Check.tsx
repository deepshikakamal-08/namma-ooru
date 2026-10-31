import { useEffect, useState } from "react";
import { api, type Application, type CheckItem } from "../api";
import { SOURCE, label } from "../i18n";
import { speak } from "../lib/audio";
import { go, useApp } from "../store";
import { Badge, Btn, ErrorBox, Screen, Spinner } from "../ui";
import { Icon } from "../icons";

function Item({ it }: { it: CheckItem }) {
  const { t, lang } = useApp();
  const cp = it.correction_path;
  const say = () => {
    let s = `${it.label[lang]}: ${t(it.result)}. ${it.reason[lang]}.`;
    if (cp) s += ` ${t("goTo")}: ${cp.office[lang]}. ${cp.text[lang]}`;
    speak(s, lang);
  };
  return (
    <div className={`check check-${it.result}`}>
      <div className="check-head">
        <b>{it.label[lang]}</b>
        <Badge v={it.result} />
      </div>
      <div className="values">
        {it.values.map((v, i) => <div key={i} className="kv"><span>{label(SOURCE, v.source, lang)}</span><b>{String(v.value)}</b></div>)}
      </div>
      <p className="reason">{it.reason[lang]}</p>
      {cp && (
        <div className="path">
          <div className="path-title"><Icon name="office" size={20} /> {t("correctionPath")}</div>
          {(cp.offices?.length ? cp.offices : [{ record: cp.documents[0], office: cp.office, text: cp.text }]).map((o) => (
            <div key={o.record} className="path-office"><b>{o.office[lang]}</b><span>{o.text[lang]}</span></div>
          ))}
          <ol>{cp.steps[lang].map((s, i) => <li key={i}>{s}</li>)}</ol>
        </div>
      )}
      <button className="link" onClick={say}><Icon name="speaker" size={18} /> {t("readAloud")}</button>
    </div>
  );
}

export default function Check({ appId }: { appId: string }) {
  const { t, lang } = useApp();
  const [app, setApp] = useState<Application | null>(null);
  const [error, setError] = useState<unknown>(null);

  const load = () => { setError(null); api.get(appId).then(setApp).catch(setError); };
  useEffect(load, [appId]);

  const res = app?.check_result;
  useEffect(() => {
    if (!res) return;
    const bad = res.items.filter((i) => i.result !== "same");
    speak(bad.length ? `${t("toFix")}: ${bad.map((i) => `${i.label[lang]}, ${t(i.result)}`).join(". ")}` : t("allGood"), lang);
  }, [res, lang]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!app) return <Screen title={t("checkTitle")} back={() => go(`docs/${appId}`)}>{error ? <ErrorBox error={error} onRetry={load} /> : <Spinner text={t("loading")} />}</Screen>;
  if (!res) return <Screen title={t("checkTitle")} back={() => go(`docs/${appId}`)}><Btn big onClick={() => go(`docs/${appId}`)}>{t("checkNow")}</Btn></Screen>;
  const bad = res.items.filter((i) => i.result !== "same");
  const ok = res.items.filter((i) => i.result === "same");

  return (
    <Screen title={t("checkTitle")} back={() => go(`docs/${appId}`)}
      footer={<div className="stack">
        <Btn big kind={bad.length ? "warn" : "primary"} onClick={() => go(`submit/${appId}`)}>{bad.length ? t("submitAnyway") : t("continueSubmit")}</Btn>
        {bad.length > 0 && <div className="two"><Btn kind="ghost" onClick={() => go(`q/${appId}/0`)}>{t("fixAnswers")}</Btn><Btn kind="ghost" onClick={() => go(`docs/${appId}`)}>{t("fixDocs")}</Btn></div>}
      </div>}>
      <div className={`summary ${bad.length ? "summary-warn" : "summary-ok"}`}>
        <span className="summary-big">{bad.length ? bad.length : <Icon name="check" size={26} />}</span>
        <span>{bad.length ? t("toFix") : t("allGood")}</span>
      </div>
      {bad.map((it) => <Item key={it.field} it={it} />)}
      {ok.map((it) => <Item key={it.field} it={it} />)}
      <p className="muted small center">{t("officerDecides")}</p>
      <ErrorBox error={error} />
    </Screen>
  );
}
