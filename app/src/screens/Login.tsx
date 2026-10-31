import { useState, type FormEvent } from "react";
import { emailLogin, sendOtp, verifyOtp } from "../auth";
import { go, useApp } from "../store";
import { Btn, ErrorBox, Screen } from "../ui";
import { Logo } from "../icons";

export default function Login() {
  const { t, lang, setLang } = useApp();
  const [mode, setMode] = useState<"phone" | "email">("phone");
  const [phone, setPhone] = useState("");
  const [otp, setOtp] = useState("");
  const [sent, setSent] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);

  async function run(fn: () => Promise<void>) {
    setBusy(true); setError(null);
    try { await fn(); } catch (e) { setError(e); } finally { setBusy(false); }
  }
  const onPhone = (e: FormEvent) => {
    e.preventDefault();
    if (!sent) run(async () => { await sendOtp(phone); setSent(true); });
    else run(async () => { await verifyOtp(phone, otp); go("members"); });
  };
  const onEmail = (e: FormEvent) => { e.preventDefault(); run(async () => { await emailLogin(email.trim(), password); go("members"); }); };

  return (
    <Screen title={t("loginTitle")}>
      <div className="hero-card">
        <div className="hero-mark"><Logo size={56} /></div>
        <h2>{t("appName")}</h2>
        <p>{t("tagline")}</p>
        <div className="seg">
          <button className={lang === "ta" ? "on" : ""} onClick={() => setLang("ta")}>தமிழ்</button>
          <button className={lang === "en" ? "on" : ""} onClick={() => setLang("en")}>English</button>
        </div>
      </div>

      {mode === "phone" ? (
        <form className="card" onSubmit={onPhone}>
          <label className="field">{t("phoneLabel")}
            <div className="phone-row"><span className="cc">+91</span>
              <input inputMode="numeric" autoComplete="tel" maxLength={14} value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="98765 43210" required disabled={sent} />
            </div>
          </label>
          {sent && (
            <label className="field">{t("otpLabel")}
              <input className="otp" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={otp} onChange={(e) => setOtp(e.target.value.replace(/\D/g, ""))} required autoFocus />
            </label>
          )}
          <ErrorBox error={error} />
          <Btn type="submit" big disabled={busy || phone.replace(/\D/g, "").length < 10 || (sent && otp.length < 6)}>
            {busy ? t("loading") : sent ? t("verify") : t("sendOtp")}
          </Btn>
          {sent && <button type="button" className="link" onClick={() => { setSent(false); setOtp(""); }}>{t("back")}</button>}
        </form>
      ) : (
        <form className="card" onSubmit={onEmail}>
          <label className="field">{t("email")}<input type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required /></label>
          <label className="field">{t("password")}<input type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required /></label>
          <ErrorBox error={error} />
          <Btn type="submit" big disabled={busy}>{busy ? t("loading") : t("loginTitle")}</Btn>
        </form>
      )}
      <div className="center-links">
        <button className="link" onClick={() => { setMode(mode === "phone" ? "email" : "phone"); setError(null); }}>{mode === "phone" ? t("useEmail") : t("usePhone")}</button>
        <a className="link" href="#/officer">{t("officerLink")}</a>
      </div>
    </Screen>
  );
}
