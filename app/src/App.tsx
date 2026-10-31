import { lazy, Suspense, useEffect } from "react";
import Check from "./screens/Check";
import Documents from "./screens/Documents";
import Home from "./screens/Home";
import Login from "./screens/Login";
import Members from "./screens/Members";
import MyApps from "./screens/MyApps";
import Questions from "./screens/Questions";
import { Done, Submit } from "./screens/Submit";
import { go, useApp, useRoute } from "./store";
import { Spinner } from "./ui";

const OfficerApp = lazy(() => import("./officer/OfficerApp"));

export default function App() {
  const r = useRoute();
  const { session, member } = useApp();
  const [page, a, b] = r;

  // where you are allowed to be
  const needLogin = page !== "officer" && page !== "login" && !session;
  const needMember = !!session && page !== "officer" && page !== "login" && page !== "members" && !member;
  useEffect(() => {
    if (needLogin) go("login");
    else if (needMember) go("members");
    else if (!page) go(session ? (member ? "home" : "members") : "login");
    else if (page === "login" && session) go(member ? "home" : "members");
  }, [needLogin, needMember, page, session, member]);

  if (page === "officer") return <Suspense fallback={<Spinner />}><OfficerApp /></Suspense>;
  if (needLogin || needMember || !page) return <Spinner />;
  switch (page) {
    case "login": return <Login />;
    case "members": return <Members />;
    case "home": return <Home />;
    case "q": return <Questions key={`${a}-${b}`} appId={a} index={Number(b) || 0} />;
    case "docs": return <Documents appId={a} />;
    case "check": return <Check appId={a} />;
    case "submit": return <Submit appId={a} />;
    case "done": return <Done appId={a} />;
    case "my": return <MyApps />;
    default: return <Home />;
  }
}
