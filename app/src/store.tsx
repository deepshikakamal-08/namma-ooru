import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { currentMember, setMember as saveMember, type Lang } from "./api";
import { getSession, onSession, type Session } from "./auth";
import { tr, type Key } from "./i18n";
import { load, save } from "./storage";

// ---------- tiny hash router: #/path/param ----------
export function useRoute(): string[] {
  const read = () => (window.location.hash.replace(/^#\/?/, "") || "").split("/").filter(Boolean);
  const [parts, setParts] = useState(read);
  useEffect(() => {
    const on = () => { setParts(read()); window.scrollTo(0, 0); };
    window.addEventListener("hashchange", on);
    return () => window.removeEventListener("hashchange", on);
  }, []);
  return parts;
}
export const go = (path: string) => { window.location.hash = "#/" + path.replace(/^\//, ""); };

// ---------- app state ----------
interface Ctx {
  lang: Lang;
  setLang: (l: Lang) => void;
  t: (k: Key) => string;
  session: Session | null;
  member: ReturnType<typeof currentMember>;
  refreshMember: () => void;
  signOutMember: () => void;
}
const C = createContext<Ctx | null>(null);

export function Provider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(() => load<Lang>("nammaooru.lang", "ta"));
  const [session, setSession] = useState<Session | null>(getSession());
  const [member, setMemberState] = useState(currentMember());
  useEffect(() => onSession((s) => { setSession(s); if (!s) { saveMember(null); setMemberState(null); } }), []);
  useEffect(() => { document.documentElement.lang = lang; }, [lang]);
  const value: Ctx = {
    lang,
    setLang: (l) => { setLangState(l); save("nammaooru.lang", l); },
    t: (k) => tr(lang, k),
    session,
    member,
    refreshMember: () => setMemberState(currentMember()),
    signOutMember: () => { saveMember(null); setMemberState(null); },
  };
  return <C.Provider value={value}>{children}</C.Provider>;
}

export function useApp() {
  const c = useContext(C);
  if (!c) throw new Error("Provider missing");
  return c;
}
