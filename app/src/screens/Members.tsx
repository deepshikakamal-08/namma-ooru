import { useEffect, useState } from "react";
import { api, setMember, type Lang, type Member } from "../api";
import { logout } from "../auth";
import { go, useApp } from "../store";
import { Btn, ErrorBox, PinPad, Screen, Spinner } from "../ui";

export default function Members() {
  const { t, lang, refreshMember } = useApp();
  const [list, setList] = useState<Member[] | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [picked, setPicked] = useState<Member | null>(null);
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [newName, setNewName] = useState<string | null>(null);
  const [pin, setPin] = useState("");
  const [busy, setBusy] = useState(false);

  const load = () => { setError(null); api.members().then(setList).catch(setError); };
  useEffect(load, []);

  function enter(id: string, display: string, l: Lang, token: string, seconds: number) {
    setMember({ id, name: display, lang: l, token, expires: Date.now() + seconds * 1000 - 30_000 });
    refreshMember();
    go("home");
  }

  async function unlock(p: string) {
    if (!picked) return;
    setBusy(true); setError(null);
    try {
      const r = await api.unlock(picked.id, p);
      enter(picked.id, r.display_name, picked.lang, r.member_session, r.expires_in);
    } catch (e) { setError(e); setPin(""); load(); } finally { setBusy(false); }
  }

  async function create(p: string) {
    setBusy(true); setError(null);
    try {
      const r = await api.addMember((newName ?? "").trim(), lang, p);
      enter(r.id, r.display_name, r.lang, r.member_session, r.expires_in);
    } catch (e) { setError(e); setPin(""); } finally { setBusy(false); }
  }

  if (picked || newName) {
    const isNew = !picked;
    const shown = picked?.display_name ?? newName ?? "";
    return (
      <Screen title={isNew ? t("newPin") : t("enterPin")} back={() => { setPicked(null); setNewName(null); setPin(""); setError(null); if (isNew) setAdding(true); }}>
        <div className="card center">
          <div className="avatar big">{shown.slice(0, 1).toUpperCase()}</div>
          <h2>{shown}</h2>
          {isNew && <p className="muted">{t("pinHint")}</p>}
          <PinPad value={pin} onChange={setPin} onDone={(v) => (isNew ? create(v) : unlock(v))} />
          {busy && <Spinner />}
          <ErrorBox error={error} />
        </div>
      </Screen>
    );
  }

  return (
    <Screen title={t("whoIsUsing")}>
      {!list && !error && <Spinner text={t("loading")} />}
      <ErrorBox error={error} onRetry={load} />
      <div className="member-grid">
        {list?.map((m) => (
          <button key={m.id} className="member" onClick={() => { setPicked(m); setPin(""); setError(null); }} disabled={m.locked}>
            <span className="avatar">{m.display_name.slice(0, 1).toUpperCase()}</span>
            <span className="member-name">{m.display_name}</span>
            {m.locked && <span className="badge badge-red">{t("locked")}</span>}
          </button>
        ))}
      </div>
      {adding ? (
        <form className="card" onSubmit={(e) => { e.preventDefault(); if (name.trim()) { setNewName(name.trim()); setAdding(false); setPin(""); } }}>
          <label className="field">{t("memberName")}<input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} autoFocus required /></label>
          <Btn type="submit" big disabled={!name.trim()}>{t("next")}</Btn>
        </form>
      ) : (
        <Btn kind="ghost" big onClick={() => { setAdding(true); setName(""); }}>{t("addMember")}</Btn>
      )}
      <div className="center-links"><button className="link" onClick={() => { logout(); go("login"); }}>{t("logout")}</button></div>
    </Screen>
  );
}
