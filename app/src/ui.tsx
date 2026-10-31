import type { ReactNode } from "react";
import { ApiError, type Result, type Status } from "./api";
import { useApp } from "./store";
import { Icon, Logo } from "./icons";

export function Screen({ title, back, children, footer }: { title?: string; back?: () => void; children: ReactNode; footer?: ReactNode }) {
  const { lang, setLang } = useApp();
  return (
    <div className="screen">
      <header className="bar">
        {back ? <button className="icon-btn" onClick={back} aria-label="Back"><Icon name="back" /></button> : <span className="mark"><Logo size={30} onDark /></span>}
        <h1 className="bar-title">{title}</h1>
        <button className="lang-btn" onClick={() => setLang(lang === "ta" ? "en" : "ta")} aria-label="Change language">
          {lang === "ta" ? "EN" : "தமிழ்"}
        </button>
      </header>
      <main className="body">{children}</main>
      {footer && <footer className="foot">{footer}</footer>}
    </div>
  );
}

export function Btn({ children, onClick, kind = "primary", disabled, big, type = "button" }: {
  children: ReactNode; onClick?: () => void; kind?: "primary" | "ghost" | "warn" | "danger"; disabled?: boolean; big?: boolean; type?: "button" | "submit";
}) {
  return <button type={type} className={`btn btn-${kind}${big ? " btn-big" : ""}`} onClick={onClick} disabled={disabled}>{children}</button>;
}

const TONE: Record<string, string> = { same: "ok", probably_same: "amber", different: "red", low_confidence: "grey",
  draft: "grey", submitted: "blue", pack_ready: "blue", approved: "ok", returned: "amber" };

export function Badge({ v }: { v: Result | Status }) {
  const { t } = useApp();
  const key = (["draft", "submitted", "pack_ready", "approved", "returned"].includes(v) ? `st_${v}` : v) as any;
  return <span className={`badge badge-${TONE[v] ?? "grey"}`}>{t(key)}</span>;
}

export function Spinner({ text }: { text?: string }) {
  return <div className="spin-wrap" role="status"><span className="spinner" />{text && <span>{text}</span>}</div>;
}

export function ErrorBox({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  const { t } = useApp();
  if (!error) return null;
  return (
    <div className="error" role="alert">
      <span>{errText(error, t)}</span>
      {onRetry && <button className="link" onClick={onRetry}>{t("retry")}</button>}
    </div>
  );
}

export function errText(e: unknown, t: (k: any) => string) {
  if (e instanceof ApiError) {
    if (e.code === "NETWORK") return t("network");
    return e.message;
  }
  if (e instanceof Error && e.message === "network") return t("network");
  return e instanceof Error ? e.message : t("generic");
}

export function PinPad({ value, onChange, onDone }: { value: string; onChange: (v: string) => void; onDone?: (v: string) => void }) {
  const press = (d: string) => {
    if (value.length >= 4) return;
    const v = value + d;
    onChange(v);
    if (v.length === 4) onDone?.(v);
  };
  return (
    <div className="pin">
      <div className="pin-dots" aria-label={`${value.length} of 4 digits`}>
        {[0, 1, 2, 3].map((i) => <span key={i} className={i < value.length ? "dot on" : "dot"} />)}
      </div>
      <div className="pin-grid">
        {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((d) => <button key={d} className="pin-key" onClick={() => press(d)}>{d}</button>)}
        <span />
        <button className="pin-key" onClick={() => press("0")}>0</button>
        <button className="pin-key" aria-label="Delete" onClick={() => onChange(value.slice(0, -1))}><Icon name="del" size={26} /></button>
      </div>
    </div>
  );
}
