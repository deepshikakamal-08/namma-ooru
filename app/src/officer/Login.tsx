import { useState, type FormEvent } from "react";
import { login, USE_MOCK } from "./api";
import "./officer.css";

export default function Login({ onDone }: { onDone: () => void }) {
  const [email, setEmail] = useState(USE_MOCK ? "officer.demo@nammaooru.test" : "");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await login(email.trim(), password);
      onDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Login failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="ofc ofc-login-wrap">
      <form className="ofc-card ofc-login" onSubmit={submit}>
        <h1>Officer login</h1>
        <p className="ofc-muted">Namma Ooru · review pre-checked applications</p>

        <label className="ofc-label">
          Email
          <input className="ofc-input" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="username" />
        </label>
        <label className="ofc-label">
          Password
          <input className="ofc-input" type="password" required value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" />
        </label>

        {error && <p className="ofc-error">{error}</p>}

        <button className="ofc-btn ofc-btn-primary ofc-btn-big" disabled={busy}>
          {busy ? "Signing in…" : "Sign in"}
        </button>
        {USE_MOCK && <p className="ofc-muted ofc-small">Demo mode: password is demo123</p>}
      </form>
    </div>
  );
}
