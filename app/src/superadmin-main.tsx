import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import Portal from "./officer/OfficerApp";

// Super admin page (/superadmin): Namma Ooru team only, password + authenticator code.
createRoot(document.getElementById("root")!).render(<StrictMode><Portal kind="super" /></StrictMode>);
