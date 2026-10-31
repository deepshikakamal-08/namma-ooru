import { useEffect, useRef, useState } from "react";
import { api, type Application, type Question, type Service } from "../api";
import { MAX_RECORD_SECONDS } from "../config";
import { OPTION, label } from "../i18n";
import { speak, stopSpeaking } from "../lib/audio";
import { startRecording, type Recording } from "../lib/recorder";
import { go, useApp } from "../store";
import { Btn, ErrorBox, Screen, Spinner } from "../ui";
import { service as getService } from "./data";
import { Icon } from "../icons";

type Phase = "idle" | "recording" | "thinking" | "heard" | "typing";

const EXPECTED: Record<string, string> = { name: "name", number: "number", phone: "phone", address: "address", choice: "choice" };
function expectedFor(q: Question) {
  if (q.key === "age") return "age";
  if (q.key === "aadhaar_last4") return "number";
  return EXPECTED[q.type] ?? "text";
}

/** Turn what was heard/typed into the value we store. */
function clean(q: Question, raw: string, parsed?: unknown): string | number {
  const text = raw.trim();
  if (q.key === "aadhaar_last4") return text.replace(/\D/g, "").slice(-4);
  if (q.type === "phone") return text.replace(/\D/g, "").slice(-10);
  if (q.key === "age" || q.type === "number") {
    if (typeof parsed === "number") return parsed;
    const d = text.replace(/\D/g, "");
    return d ? (q.key === "age" ? Number(d) : d) : text;
  }
  if (q.type === "name" && typeof parsed === "string" && parsed) return parsed;
  return text;
}

function valid(q: Question, v: string | number): boolean {
  const s = String(v);
  if (!s.trim()) return false;
  if (q.key === "aadhaar_last4") return /^\d{4}$/.test(s);
  if (q.type === "phone") return /^\d{10}$/.test(s);
  if (q.key === "age") return Number(s) > 0 && Number(s) < 120;
  return true;
}

export default function Questions({ appId, index }: { appId: string; index: number }) {
  const { t, lang } = useApp();
  const [svc, setSvc] = useState<Service | null>(null);
  const [app, setApp] = useState<Application | null>(null);
  const [phase, setPhase] = useState<Phase>("idle");
  const [heard, setHeard] = useState<string | number>("");
  const [source, setSource] = useState<"voice" | "typed">("voice");
  const [typed, setTyped] = useState("");
  const [error, setError] = useState<unknown>(null);
  const [saving, setSaving] = useState(false);
  const rec = useRef<Recording | null>(null);
  const timer = useRef<number | null>(null);

  useEffect(() => {
    setError(null);
    api.get(appId).then(async (a) => {
      setApp(a);
      if (a.status !== "draft") { go("my"); return; }
      setSvc((await getService(lang, a.service_id)) ?? null);
    }).catch(setError);
  }, [appId, lang]);

  const q = svc?.questions[index];
  // read the question aloud when it appears
  useEffect(() => {
    if (!q) return;
    setPhase("idle"); setHeard(""); setTyped(""); setError(null);
    const prev = app?.answers[q.key]?.value;
    if (prev !== undefined && prev !== "") { setHeard(prev); setSource((app?.answers[q.key]?.source as any) ?? "typed"); setPhase("heard"); }
    speak(q.ask, lang);
    return () => stopSpeaking();
  }, [q?.key, lang]); // eslint-disable-line react-hooks/exhaustive-deps

  if (error && !svc) return <Screen title={t("question")} back={() => go("home")}><ErrorBox error={error} onRetry={() => go(`q/${appId}/${index}`)} /></Screen>;
  if (!svc || !app || !q) return <Screen title={t("question")}><Spinner text={t("loading")} /></Screen>;
  const total = svc.questions.length;

  async function startMic() {
    setError(null); stopSpeaking();
    try {
      rec.current = await startRecording();
      setPhase("recording");
      timer.current = window.setTimeout(stopMic, MAX_RECORD_SECONDS * 1000);
    } catch {
      setError(new Error(t("micError")));
      setPhase("typing");
    }
  }

  async function stopMic() {
    if (timer.current) window.clearTimeout(timer.current);
    const r = rec.current;
    if (!r) return;
    rec.current = null;
    setPhase("thinking");
    try {
      const audio = await r.stop();
      const res = await api.transcribe(audio.blob, lang, expectedFor(q!));
      const v = clean(q!, String(res.parsed?.value ?? res.text ?? ""), res.parsed?.value);
      if (!String(v).trim()) throw new Error(t("micError"));
      setHeard(v); setSource("voice"); setPhase("heard");
      speak(`${t("heard")}: ${v}. ${t("isRight")}`, lang);
    } catch (e) {
      setError(e); setPhase("typing");
    }
  }

  async function commit(value: string | number, src: "voice" | "typed") {
    if (!valid(q!, value)) { setError(new Error(t("typeAnswer"))); setPhase("typing"); return; }
    setSaving(true); setError(null);
    try {
      const r = await api.answer(appId, q!.key, value, src);
      setApp({ ...app!, answers: r.answers });
      stopSpeaking();
      go(index + 1 < total ? `q/${appId}/${index + 1}` : `docs/${appId}`);
    } catch (e) { setError(e); } finally { setSaving(false); }
  }

  async function typedDone() {
    let v: string | number = typed;
    if (q!.type === "number" && q!.key === "age" && !/\d/.test(typed)) {
      try { const p = await api.parse(typed, "age"); if (typeof p.value === "number") v = p.value; } catch { /* keep text */ }
    }
    commit(clean(q!, String(v), typeof v === "number" ? v : undefined), "typed");
  }

  return (
    <Screen title={`${t("question")} ${index + 1} ${t("of")} ${total}`} back={() => go(index > 0 ? `q/${appId}/${index - 1}` : "home")}>
      <div className="progress"><span style={{ width: `${((index + 1) / total) * 100}%` }} /></div>
      <div className="ask">
        <p className="ask-text">{q.ask}</p>
        <button className="icon-btn" aria-label={t("readAloud")} onClick={() => speak(q.ask, lang)}><Icon name="speaker" /></button>
      </div>

      {q.type === "choice" && q.options ? (
        <div className="choices">
          {q.options.map((o) => <Btn key={o} kind="ghost" big disabled={saving} onClick={() => commit(o, "typed")}>{label(OPTION, o, lang)}</Btn>)}
        </div>
      ) : phase === "heard" ? (
        <div className="card center">
          <div className="muted">{t("heard")}</div>
          <div className="heard">{q.type === "choice" ? label(OPTION, String(heard), lang) : String(heard)}</div>
          <div className="muted">{t("isRight")}</div>
          <div className="two">
            <Btn big disabled={saving} onClick={() => commit(heard, source)}><Icon name="check" /> {t("yesRight")}</Btn>
            <Btn kind="ghost" big onClick={() => { setTyped(String(heard)); setPhase("typing"); }}><Icon name="edit" size={18} /> {t("change")}</Btn>
          </div>
        </div>
      ) : phase === "typing" ? (
        <form className="card" onSubmit={(e) => { e.preventDefault(); typedDone(); }}>
          <label className="field">{t("typeAnswer")}
            <input autoFocus value={typed} onChange={(e) => setTyped(e.target.value)}
              inputMode={q.type === "number" || q.type === "phone" || q.key === "aadhaar_last4" ? "numeric" : "text"}
              maxLength={q.key === "aadhaar_last4" ? 4 : q.type === "phone" ? 14 : 200} />
          </label>
          <div className="two">
            <Btn type="submit" big disabled={saving || !typed.trim()}>{t("next")}</Btn>
            <Btn kind="ghost" big onClick={() => setPhase("idle")}><Icon name="mic" /></Btn>
          </div>
        </form>
      ) : (
        <div className="mic-area">
          <button className={`mic ${phase === "recording" ? "rec" : ""}`} onClick={phase === "recording" ? stopMic : startMic} disabled={phase === "thinking"} aria-label={t("tapToSpeak")}>
            {phase === "thinking" ? <span className="spinner" /> : <Icon name="mic" size={54} />}
          </button>
          <p className="mic-hint">{phase === "recording" ? t("listening") : phase === "thinking" ? t("thinking") : t("tapToSpeak")}</p>
          <button className="link" onClick={() => setPhase("typing")}>{t("typeInstead")}</button>
        </div>
      )}
      <ErrorBox error={error} />
    </Screen>
  );
}
