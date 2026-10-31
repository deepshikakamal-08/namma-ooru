import { useEffect, useRef, useState } from "react";
import { api, type AppDoc, type Application, type DocSpec, type Extracted, type Service } from "../api";
import { MAX_PHOTO_SIDE } from "../config";
import { inspect, type Inspection } from "../lib/quality";
import { takePhoto } from "../lib/camera";
import { go, useApp } from "../store";
import { Btn, ErrorBox, Screen, Spinner } from "../ui";
import { service as getService } from "./data";
import { Icon } from "../icons";

const FIELDS: { key: keyof Extracted; en: string; ta: string }[] = [
  { key: "name", en: "Name", ta: "பெயர்" },
  { key: "date_of_birth", en: "Date of birth", ta: "பிறந்த தேதி" },
  { key: "address", en: "Address", ta: "முகவரி" },
  { key: "phone", en: "Phone", ta: "கைபேசி" },
  { key: "aadhaar_last4", en: "Aadhaar (last 4)", ta: "ஆதார் (கடைசி 4)" },
];

function readFile(f: File): Promise<string> {
  return new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.onerror = rej; r.readAsDataURL(f); });
}

async function toJpeg(dataUrl: string): Promise<Blob> {
  const img = await new Promise<HTMLImageElement>((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = dataUrl; });
  const scale = Math.min(1, MAX_PHOTO_SIDE / Math.max(img.width, img.height));
  const c = document.createElement("canvas");
  c.width = Math.round(img.width * scale); c.height = Math.round(img.height * scale);
  c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
  return new Promise((res) => c.toBlob((b) => res(b!), "image/jpeg", 0.85));
}

function DocCard({ spec, doc, appId, onChange }: { spec: DocSpec; doc?: AppDoc; appId: string; onChange: () => void }) {
  const { t, lang } = useApp();
  const input = useRef<HTMLInputElement>(null);
  const [pending, setPending] = useState<{ url: string; insp: Inspection } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [edit, setEdit] = useState<Partial<Extracted> | null>(null);
  const [dup, setDup] = useState(false);

  // In-app camera only. On the phone app (APK) this opens the camera directly, with no gallery.
  // In a web browser we fall back to the file input with capture="environment".
  async function shoot() {
    setError(null);
    try {
      const r = await takePhoto();
      if (r.kind === "photo") await gotPhoto(r.dataUrl);
      else if (r.kind === "use-file-input") input.current?.click();
      else if (r.kind === "denied") setError(new Error(t("cameraDenied")));
    } catch (e) { setError(e); }
  }

  async function picked(f?: File | null) {
    if (!f) return;
    await gotPhoto(await readFile(f));
  }

  async function gotPhoto(url: string) {
    setError(null);
    const insp = await inspect(url).catch(() => ({ ok: true, quality: { blur: 0, brightness: 0, glare: 0 }, phash: "" } as Inspection));
    if (insp.ok) upload(url, insp); else setPending({ url, insp });
  }

  async function upload(url: string, insp: Inspection) {
    setPending(null); setBusy(true); setError(null);
    try {
      if (doc) await api.deleteDocument(doc.id);
      const r = await api.upload(appId, spec.key, await toJpeg(url), insp.quality, insp.phash);
      setDup(r.duplicate.found);
      if (r.extract_error) setError(new Error(r.extract_error.message));
      onChange();
    } catch (e) { setError(e); } finally { setBusy(false); if (input.current) input.current.value = ""; }
  }

  async function saveEdit() {
    if (!doc || !edit) return;
    setBusy(true); setError(null);
    try {
      const clean: Partial<Extracted> = {};
      for (const f of FIELDS) {
        const v = (edit[f.key] ?? "").toString().trim();
        if (v && v !== (doc.extracted?.[f.key] ?? "")) (clean as any)[f.key] = f.key === "aadhaar_last4" ? v.replace(/\D/g, "").slice(-4) : v;
      }
      if (Object.keys(clean).length) await api.fixDocument(doc.id, clean);
      setEdit(null); onChange();
    } catch (e) { setError(e); } finally { setBusy(false); }
  }

  const ex = doc?.extracted ?? null;
  const shown = FIELDS.filter((f) => ex && ex[f.key]);
  return (
    <div className={`doc ${doc ? "doc-done" : ""}`}>
      <div className="doc-head">
        <div><b>{spec.name}</b><div className="muted small">{spec.required ? t("required") : t("optional")}</div></div>
        {doc ? <span className="badge badge-ok"><Icon name="check" size={16} /></span> : null}
      </div>
      <input ref={input} type="file" accept="image/*" capture="environment" hidden onChange={(e) => picked(e.target.files?.[0])} />
      {pending ? (
        <div className="warn-box">
          <img src={pending.url} alt="" className="thumb" />
          <p>{t(pending.insp.reason ?? "blur")}</p>
          <div className="two">
            <Btn onClick={shoot}>{t("retake")}</Btn>
            <Btn kind="ghost" onClick={() => upload(pending.url, pending.insp)}>{t("useAnyway")}</Btn>
          </div>
        </div>
      ) : busy ? (
        <Spinner text={t("reading")} />
      ) : doc ? (
        <>
          {shown.length > 0 && !edit && (
            <div className="extracted">
              <div className="muted small">{t("readFromDoc")}</div>
              {shown.map((f) => <div key={f.key} className="kv"><span>{f[lang]}</span><b>{f.key === "aadhaar_last4" ? `XXXX XXXX ${ex![f.key]}` : String(ex![f.key])}</b></div>)}
            </div>
          )}
          {edit && (
            <div className="extracted">
              <div className="muted small">{t("fixField")}</div>
              {FIELDS.map((f) => (
                <label key={f.key} className="field small">{f[lang]}
                  <input value={(edit[f.key] as string) ?? ""} onChange={(e) => setEdit({ ...edit, [f.key]: e.target.value })}
                    inputMode={f.key === "phone" || f.key === "aadhaar_last4" ? "numeric" : "text"} maxLength={f.key === "aadhaar_last4" ? 4 : 200} />
                </label>
              ))}
              <div className="two"><Btn onClick={saveEdit}>{t("save")}</Btn><Btn kind="ghost" onClick={() => setEdit(null)}>{t("cancel")}</Btn></div>
            </div>
          )}
          {!edit && (
            <div className="two">
              <Btn kind="ghost" onClick={() => setEdit({ ...(ex ?? {}) })}><Icon name="edit" size={18} /> {t("change")}</Btn>
              <Btn kind="ghost" onClick={shoot}>{t("retake")}</Btn>
            </div>
          )}
        </>
      ) : (
        <Btn big onClick={shoot}><Icon name="camera" /> {t("takePhoto")}</Btn>
      )}
      {dup && <p className="note">{t("duplicate")}</p>}
      <ErrorBox error={error} />
    </div>
  );
}

export default function Documents({ appId }: { appId: string }) {
  const { t, lang } = useApp();
  const [svc, setSvc] = useState<Service | null>(null);
  const [app, setApp] = useState<Application | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [more, setMore] = useState(false);
  const [checking, setChecking] = useState(false);

  const load = () => api.get(appId).then(async (a) => { setApp(a); setSvc((await getService(lang, a.service_id)) ?? null); }).catch(setError);
  useEffect(() => { load(); }, [appId, lang]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!svc || !app) return <Screen title={t("documents")} back={() => go("home")}>{error ? <ErrorBox error={error} onRetry={load} /> : <Spinner text={t("loading")} />}</Screen>;
  const byType = new Map(app.documents.map((d) => [d.doc_type, d]));
  const main = svc.documents; // show every document this service needs, nothing hidden
  const rest = svc.documents.filter(() => false);
  const hasAadhaar = byType.has("aadhaar");

  async function check() {
    if (!hasAadhaar) { setError(new Error(t("needAadhaar"))); return; }
    setChecking(true); setError(null);
    try { await api.check(appId); go(`check/${appId}`); } catch (e) { setError(e); } finally { setChecking(false); }
  }

  return (
    <Screen title={t("documents")} back={() => go(`q/${appId}/${svc.questions.length - 1}`)}
      footer={<Btn big disabled={checking} onClick={check}>{checking ? t("loading") : t("checkNow")}</Btn>}>
      <p className="lead">{t("docsIntro")}</p>
      {main.map((d) => <DocCard key={d.key} spec={d} doc={byType.get(d.key)} appId={appId} onChange={load} />)}
      {rest.length > 0 && (more
        ? rest.map((d) => <DocCard key={d.key} spec={d} doc={byType.get(d.key)} appId={appId} onChange={load} />)
        : <button className="link" onClick={() => setMore(true)}>+ {rest.length} {lang === "ta" ? "மற்ற ஆவணங்கள்" : "more documents"}</button>)}
      <ErrorBox error={error} />
    </Screen>
  );
}
