import { useState, type FormEvent } from "react";
import { login, verifyMfa, USE_MOCK, type LoginStep } from "./api";
import type { StaffRole } from "./types";
import { Logo } from "../icons";
import "./officer.css";

// Sign-in for the staff portal (officer, admin: email + password) and the super admin page
// (email + password, then two-step verification with an authenticator app:
// (first time: scan a QR code to set it up; after that: just type the 6-digit code).
export default function Login({ onDone, allowed, title, subtitle }: { onDone: () => void; allowed: StaffRole[]; title: string; subtitle: string }) {
  const superPage = allowed.includes("superadmin");
  const [email, setEmail] = useState(USE_MOCK ? (allowed.includes("superadmin") ? "superadmin@nammaooru.test" : "officer.demo@nammaooru.test") : "");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [step, setStep] = useState<LoginStep | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run(fn: () => Promise<LoginStep>) {
    setBusy(true);
    setError(null);
    try {
      const next = await fn();
      if (next.step === "done") onDone();
      else { setStep(next); setCode(""); }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Login failed");
    } finally {
      setBusy(false);
    }
  }
  const submitPassword = (e: FormEvent) => { e.preventDefault(); run(() => login(email.trim(), password, allowed)); };
  const submitCode = (e: FormEvent) => {
    e.preventDefault();
    if (step && step.step !== "done") run(() => verifyMfa(step.pending, step.factorId, code));
  };

  const codeBox = (
    <label className="ofc-label">
      6-digit code
      <input className="ofc-input ofc-code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} required autoFocus
        value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} placeholder="123456" />
    </label>
  );

  return (
    <div className="ofc ofc-login-wrap">
      {!step || step.step === "done" ? (
        <form className="ofc-card ofc-login" onSubmit={submitPassword}>
          <div className="ofc-login-head"><Logo size={40} /><div><h1>{title}</h1><p className="ofc-muted">{subtitle}</p></div></div>
          <label className="ofc-label">
            Email
            <input className="ofc-input" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="username" />
          </label>
          <label className="ofc-label">
            Password
            <input className="ofc-input" type="password" required value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" />
          </label>
          {error && <p className="ofc-error">{error}</p>}
          <button className="ofc-btn ofc-btn-primary ofc-btn-big" disabled={busy}>{busy ? "Signing in…" : superPage ? "Continue" : "Sign in"}</button>
          {superPage && <p className="ofc-muted ofc-small">Step 1 of 2 · Next: code from your authenticator app</p>}
          {USE_MOCK && <p className="ofc-muted ofc-small">Demo mode: password demo123{superPage ? ", code 123456" : ""}</p>}
        </form>
      ) : step.step === "enroll" ? (
        <form className="ofc-card ofc-login ofc-login-wide" onSubmit={submitCode}>
          <h1>Set up two-step verification</h1>
          <p className="ofc-muted">The super admin account needs a second step. You do this once.</p>
          <ol className="ofc-steps">
            <li>Install <b>Google Authenticator</b> or <b>Microsoft Authenticator</b> on your phone.</li>
            <li>In the app, tap <b>+</b> → <b>Scan a QR code</b>, and scan this:
              <div className="ofc-qr">{step.qr ? <img src={step.qr} alt="QR code for the authenticator app" /> : <span className="ofc-muted">QR code appears here</span>}</div>
              <span className="ofc-muted ofc-small">Can't scan? Enter this key instead:</span>
              <div className="ofc-mono ofc-secret">{step.secret}</div>
            </li>
            <li>Type the 6-digit code the app shows.</li>
          </ol>
          {codeBox}
          {error && <p className="ofc-error">{error}</p>}
          <button className="ofc-btn ofc-btn-primary ofc-btn-big" disabled={busy || code.length !== 6}>{busy ? "Checking…" : "Verify and sign in"}</button>
          <button type="button" className="ofc-btn ofc-btn-ghost" onClick={() => { setStep(null); setError(null); }}>Back</button>
        </form>
      ) : (
        <form className="ofc-card ofc-login" onSubmit={submitCode}>
          <h1>Two-step verification</h1>
          <p className="ofc-muted">Open your authenticator app and type the 6-digit code for <b>Namma Ooru</b>.</p>
          {codeBox}
          {error && <p className="ofc-error">{error}</p>}
          <button className="ofc-btn ofc-btn-primary ofc-btn-big" disabled={busy || code.length !== 6}>{busy ? "Checking…" : "Verify and sign in"}</button>
          <button type="button" className="ofc-btn ofc-btn-ghost" onClick={() => { setStep(null); setError(null); }}>Back</button>
        </form>
      )}
    </div>
  );
}
